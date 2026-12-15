import os
import random
import re
import time
import urllib.request
import uuid
from collections import OrderedDict
from typing import Any, Optional
from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    File,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from pydantic import BaseModel
from sqlalchemy import (
    BigInteger,
    Column,
    Integer,
    LargeBinary,
    String,
    Text,
    create_engine,
    text,
    update,
)
from sqlalchemy.orm import Session, declarative_base, sessionmaker

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://neondb_owner:npg_4VqLTHWCsX9g@"
    "ep-spring-scene-ber1gwpw-pooler.c-9.us-east-2.aws.neon.tech/"
    "neondb?sslmode=require&channel_binding=require",
)

REVALIDATE_URL = os.getenv("REVALIDATE_URL", "https://thootha.ai/api/revalidate")
REVALIDATE_SECRET = os.getenv("REVALIDATE_SECRET", "")

engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    pool_recycle=280,
    pool_size=5,
    max_overflow=10,
    connect_args={"connect_timeout": 10},
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class Blog(Base):
    __tablename__ = "blogs"
    id = Column(BigInteger, primary_key=True, index=True)
    slug = Column(String(255), unique=True, index=True, nullable=False)
    title = Column(String(255))
    description = Column(Text)
    content = Column(Text)
    image_url = Column(String(500))
    views = Column(Integer, default=0, nullable=False)


class UploadedImage(Base):
    __tablename__ = "uploaded_images"
    id = Column(String(100), primary_key=True, index=True)
    content_type = Column(String(100), default="image/png")
    data = Column(LargeBinary, nullable=False)


Base.metadata.create_all(bind=engine)

with engine.begin() as conn:
    conn.execute(
        text("ALTER TABLE blogs ADD COLUMN IF NOT EXISTS views INTEGER NOT NULL DEFAULT 0;")
    )

app = FastAPI()

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:3000",
        "http://localhost:3001",
        "https://blog-editor-4uh.pages.dev",
        "https://thootha.ai",
        "https://www.thootha.ai",
    ],
    allow_origin_regex=r"https://.*\.blog-editor-4uh\.pages\.dev",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory cache for blog list & uploaded images so warm responses are instant
CACHE_TTL_SECONDS = 300
_BLOG_LIST_CACHE: dict[str, Any] = {"data": None, "expires_at": 0.0}
_IMAGE_CACHE: OrderedDict[str, tuple[bytes, str]] = OrderedDict()
MAX_CACHED_IMAGES = 50


def invalidate_blogs_cache() -> None:
    _BLOG_LIST_CACHE["data"] = None
    _BLOG_LIST_CACHE["expires_at"] = 0.0


class BlogCreate(BaseModel):
    title: str
    description: str
    content: str
    image_url: str


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def slugify(title: str, max_length: int = 80) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
    return slug[:max_length].strip("-") or "post"


def generate_random_id(db: Session) -> int:
    while True:
        candidate = random.randint(100000000, 999999999)
        if db.query(Blog).filter(Blog.id == candidate).first() is None:
            return candidate


def generate_unique_slug(
    db: Session, title: str, exclude_id: Optional[int] = None
) -> str:
    base_slug = slugify(title)
    candidate = base_slug
    counter = 2

    while True:
        query = db.query(Blog).filter(Blog.slug == candidate)
        if exclude_id is not None:
            query = query.filter(Blog.id != exclude_id)
        if query.first() is None:
            return candidate
        candidate = f"{base_slug}-{counter}"
        counter += 1


def find_blog_by_identifier(db: Session, identifier: str) -> Optional[Blog]:
    blog = None
    if identifier.isdigit():
        blog = db.query(Blog).filter(Blog.id == int(identifier)).first()
    if not blog:
        blog = db.query(Blog).filter(Blog.slug == identifier).first()
    return blog


def serialize_blog(blog: Blog) -> dict[str, Any]:
    return {
        "id": blog.id,
        "slug": blog.slug,
        "title": blog.title,
        "description": blog.description,
        "content": blog.content,
        "image_url": blog.image_url,
        "views": blog.views or 0,
    }


def trigger_frontend_revalidate():
    if not REVALIDATE_URL:
        return
    try:
        headers = {"Content-Type": "application/json"}
        if REVALIDATE_SECRET:
            headers["x-revalidate-secret"] = REVALIDATE_SECRET
        req = urllib.request.Request(
            REVALIDATE_URL, data=b"{}", headers=headers, method="POST"
        )
        with urllib.request.urlopen(req, timeout=8):
            pass
    except Exception as exc:
        print(f"Revalidation ping failed: {exc}")


@app.get("/health")
def health_check():
    return {"status": "ok"}


@app.post("/upload-image/")
async def upload_image(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    ext = os.path.splitext(file.filename or "")[1].lower() or ".png"
    unique_name = f"{uuid.uuid4().hex}{ext}"
    image_bytes = await file.read()
    content_type = file.content_type or "image/png"

    db_image = UploadedImage(
        id=unique_name,
        content_type=content_type,
        data=image_bytes,
    )
    db.add(db_image)
    try:
        db.commit()
        _IMAGE_CACHE[unique_name] = (image_bytes, content_type)
        if len(_IMAGE_CACHE) > MAX_CACHED_IMAGES:
            _IMAGE_CACHE.popitem(last=False)
    except Exception:
        db.rollback()
        raise HTTPException(status_code=400, detail="Error saving uploaded image.")

    scheme = request.headers.get("x-forwarded-proto", request.url.scheme)
    host = request.headers.get("host", request.url.netloc)
    file_url = f"{scheme}://{host}/uploads/{unique_name}"

    return {"image_url": file_url}


@app.get("/uploads/{image_id}")
def get_uploaded_image(image_id: str, db: Session = Depends(get_db)):
    # 1. Serve immediately from RAM if already cached
    if image_id in _IMAGE_CACHE:
        _IMAGE_CACHE.move_to_end(image_id)
        cached_bytes, cached_type = _IMAGE_CACHE[image_id]
        return Response(
            content=cached_bytes,
            media_type=cached_type,
            headers={
                "Cache-Control": "public, max-age=31536000, immutable",
                "ETag": f'"{image_id}"',
            },
        )

    # 2. Otherwise load from Neon once and store in RAM
    db_image = db.query(UploadedImage).filter(UploadedImage.id == image_id).first()
    if not db_image:
        raise HTTPException(status_code=404, detail="Image not found")

    _IMAGE_CACHE[image_id] = (db_image.data, db_image.content_type)
    if len(_IMAGE_CACHE) > MAX_CACHED_IMAGES:
        _IMAGE_CACHE.popitem(last=False)

    return Response(
        content=db_image.data,
        media_type=db_image.content_type,
        headers={
            "Cache-Control": "public, max-age=31536000, immutable",
            "ETag": f'"{image_id}"',
        },
    )


@app.post("/blogs/")
def create_blog(
    blog: BlogCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    db_blog = Blog(
        id=generate_random_id(db),
        slug=generate_unique_slug(db, blog.title),
        title=blog.title,
        description=blog.description,
        content=blog.content,
        image_url=blog.image_url,
        views=0,
    )

    db.add(db_blog)
    try:
        db.commit()
        db.refresh(db_blog)
        invalidate_blogs_cache()
        background_tasks.add_task(trigger_frontend_revalidate)
        return serialize_blog(db_blog)
    except Exception:
        db.rollback()
        raise HTTPException(status_code=400, detail="Error saving the blog post.")


@app.get("/blogs/")
def get_blogs(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
):
    now = time.time()
    if (
        skip == 0
        and limit == 50
        and _BLOG_LIST_CACHE["data"] is not None
        and now < _BLOG_LIST_CACHE["expires_at"]
    ):
        return _BLOG_LIST_CACHE["data"]

    rows = db.query(Blog).order_by(Blog.id).offset(skip).limit(limit).all()
    serialized = [serialize_blog(b) for b in rows]

    if skip == 0 and limit == 50:
        _BLOG_LIST_CACHE["data"] = serialized
        _BLOG_LIST_CACHE["expires_at"] = now + CACHE_TTL_SECONDS

    return serialized


@app.get("/blogs/{identifier}")
def get_blog(identifier: str, db: Session = Depends(get_db)):
    blog = find_blog_by_identifier(db, identifier)
    if not blog:
        raise HTTPException(status_code=404, detail="Blog not found")
    return serialize_blog(blog)


@app.post("/blogs/{identifier}/view")
def increment_blog_view(identifier: str, db: Session = Depends(get_db)):
    blog = find_blog_by_identifier(db, identifier)
    if not blog:
        raise HTTPException(status_code=404, detail="Blog not found")

    try:
        # Atomic SQL increment so concurrent viewers across browsers never overwrite each other
        db.execute(
            update(Blog)
            .where(Blog.id == blog.id)
            .values(views=Blog.views + 1)
        )
        db.commit()
        db.refresh(blog)
        invalidate_blogs_cache()
        return {"id": blog.id, "slug": blog.slug, "views": blog.views}
    except Exception:
        db.rollback()
        raise HTTPException(status_code=400, detail="Error updating view count.")


@app.put("/blogs/{identifier}")
def update_blog(
    identifier: str,
    blog: BlogCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    db_blog = find_blog_by_identifier(db, identifier)
    if not db_blog:
        raise HTTPException(status_code=404, detail="Blog not found")

    db_blog.title = blog.title
    db_blog.slug = generate_unique_slug(db, blog.title, exclude_id=db_blog.id)
    db_blog.description = blog.description
    db_blog.content = blog.content
    db_blog.image_url = blog.image_url

    try:
        db.commit()
        db.refresh(db_blog)
        invalidate_blogs_cache()
        background_tasks.add_task(trigger_frontend_revalidate)
        return serialize_blog(db_blog)
    except Exception:
        db.rollback()
        raise HTTPException(status_code=400, detail="Error updating the blog post.")


@app.delete("/blogs/{identifier}")
def delete_blog(
    identifier: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    db_blog = find_blog_by_identifier(db, identifier)
    if not db_blog:
        raise HTTPException(status_code=404, detail="Blog not found")

    try:
        db.delete(db_blog)
        db.commit()
        invalidate_blogs_cache()
        background_tasks.add_task(trigger_frontend_revalidate)
        return {"message": "Blog deleted successfully", "id": db_blog.id}
    except Exception:
        db.rollback()
        raise HTTPException(status_code=400, detail="Error deleting the blog post.")
