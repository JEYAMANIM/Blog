import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { API_URL } from "../config";
import type { Blog } from "../data/initialBlogs";
import { getDisplayImageUrl } from "../utils/imageUrl";

function cleanArticleHtml(html: string): string {
    return html
        .replace(/&nbsp;|\u00A0/g, " ")
        .replace(/\sstyle=(["']).*?\1/gi, "")
        .replace(/<h1(\b[^>]*)>/gi, "<h2$1>")
        .replace(/<\/h1>/gi, "</h2>")
        .replace(/<p>\s*(<br\s*\/?>\s*)*<\/p>/gi, "")
        .replace(/(<br\s*\/?>\s*){2,}/gi, "</p><p>")
        .trim();
}

export default function BlogDetail() {
    const { id } = useParams<{ id: string }>();
    const [blog, setBlog] = useState<(Blog & { content?: string }) | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!id) {
            setLoading(false);
            return;
        }

        let isMounted = true;

        const fetchBlog = async () => {
            setLoading(true);
            try {
                const response = await fetch(
                    `${API_URL}/blogs/${encodeURIComponent(id)}`,
                    { cache: "no-store" }
                );
                if (!response.ok) {
                    if (isMounted) setBlog(null);
                    return;
                }
                const data = await response.json();
                if (isMounted) {
                    setBlog(data);
                    if (data.title) {
                        document.title = `${data.title} | BlogEditor`;
                    }
                }
            } catch (error) {
                console.error("Error fetching blog detail:", error);
                if (isMounted) setBlog(null);
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        };

        fetchBlog();

        return () => {
            isMounted = false;
            document.title = "BlogEditor | Engineering, AI & Tech Articles";
        };
    }, [id]);

    if (loading) {
        return (
            <main
                id="main-content"
                className="min-h-screen bg-[#0B0F19] text-white p-8 flex flex-col items-center justify-center gap-4"
                role="status"
                aria-live="polite"
            >
                <div
                    className="w-12 h-12 border-4 border-indigo-500/20 border-t-indigo-500 rounded-full animate-spin"
                    aria-hidden="true"
                />
                <p className="text-slate-300 text-sm font-medium">Loading article...</p>
            </main>
        );
    }

    if (!blog) {
        return (
            <main
                id="main-content"
                className="min-h-screen bg-[#0B0F19] text-white p-8 flex flex-col items-center justify-center gap-4 text-center"
            >
                <h1 className="text-3xl font-extrabold text-white">Article Not Found</h1>
                <p className="text-slate-300 text-base">
                    The article you are looking for does not exist or has been removed.
                </p>
                <Link
                    to="/"
                    aria-label="Back to all articles"
                    className="inline-flex items-center justify-center min-h-[48px] px-8 py-3 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors mt-4 shadow-lg shadow-indigo-600/30"
                >
                    ← Back to Articles
                </Link>
            </main>
        );
    }

    const cleanContent = cleanArticleHtml(blog.content || blog.description || "");

    return (
        <div className="min-h-screen w-full overflow-x-hidden bg-[#0B0F19] text-slate-200 font-sans flex flex-col justify-between">
            <main id="main-content" className="pb-24">
                <nav
                    aria-label="Breadcrumb"
                    className="max-w-6xl mx-auto px-4 sm:px-6 py-8 w-full"
                >
                    <Link
                        to="/"
                        aria-label="Return to all articles"
                        className="inline-flex items-center gap-2 min-h-[48px] text-indigo-400 hover:text-indigo-300 font-medium transition-colors w-fit focus:outline-none focus:ring-2 focus:ring-indigo-400 rounded-lg px-2"
                    >
                        <span aria-hidden="true">←</span>
                        <span>Back to Articles</span>
                    </Link>
                </nav>

                <article className="max-w-6xl mx-auto px-4 sm:px-6 w-full">
                    <header className="flex flex-col lg:flex-row gap-10 lg:gap-12 items-center mb-16 pb-12 border-b border-slate-800/80">
                        <div className="flex-1 w-full min-w-0">
                            <span className="text-xs font-bold text-indigo-200 bg-indigo-950 px-3.5 py-1.5 rounded-full border border-indigo-400/40 mb-6 inline-block tracking-wide uppercase">
                                Engineering
                            </span>
                            <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-white leading-tight mb-6 tracking-tight break-words">
                                {blog.title}
                            </h1>
                            <p className="text-base sm:text-lg text-slate-300 leading-relaxed break-words whitespace-pre-line">
                                {blog.description}
                            </p>
                        </div>

                        {blog.image_url && (
                            <div className="lg:w-[48%] w-full shrink-0">
                                <div className="rounded-2xl overflow-hidden border border-slate-800/90 bg-[#0f1320] p-2 shadow-2xl shadow-indigo-500/15 ring-1 ring-white/5">
                                    <div className="rounded-xl overflow-hidden bg-[#090c14] flex items-center justify-center">
                                        <img
                                            src={getDisplayImageUrl(blog.image_url)}
                                            alt={`Hero illustration for ${blog.title}`}
                                            loading="eager"
                                            decoding="async"
                                            onError={(e) => {
                                                const img = e.currentTarget;
                                                if (!img.dataset.fallback && blog.image_url) {
                                                    img.dataset.fallback = "true";
                                                    img.src = blog.image_url;
                                                    return;
                                                }
                                                img.style.display = "none";
                                            }}
                                            className="w-full h-auto max-h-[380px] object-contain block"
                                        />
                                    </div>
                                </div>
                            </div>
                        )}
                    </header>

                    {/* Pathi Labs–style clean editorial reading column */}
                    <div className="max-w-[740px] mx-auto w-full">
                        <div
                            className="w-full break-words text-[17px] leading-[1.85] text-slate-300 tracking-[-0.005em]
                            [&_h2]:text-[28px] [&_h2]:font-extrabold [&_h2]:text-white [&_h2]:leading-[1.3] [&_h2]:tracking-[-0.02em] [&_h2]:mt-12 [&_h2]:mb-4 [&>h2:first-child]:mt-0
                            [&_h3]:text-[21px] [&_h3]:font-bold [&_h3]:text-slate-100 [&_h3]:leading-[1.38] [&_h3]:mt-9 [&_h3]:mb-3 [&>h3:first-child]:mt-0
                            [&_p]:mt-0 [&_p]:mb-6 [&_p]:text-slate-300
                            [&_strong]:text-white [&_strong]:font-bold
                            [&_a]:text-indigo-400 [&_a]:underline [&_a]:underline-offset-4 hover:[&_a]:text-indigo-300
                            [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-7 [&_ul]:space-y-2.5
                            [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-7 [&_ol]:space-y-2.5
                            [&_li]:pl-1 [&_li::marker]:text-indigo-400
                            [&_blockquote]:my-8 [&_blockquote]:px-5 [&_blockquote]:py-4 [&_blockquote]:border-l-4 [&_blockquote]:border-indigo-500 [&_blockquote]:bg-indigo-950/30 [&_blockquote]:rounded-r-xl [&_blockquote]:text-slate-200 [&_blockquote]:italic
                            [&_pre]:my-7 [&_pre]:p-5 [&_pre]:rounded-2xl [&_pre]:bg-[#151A26] [&_pre]:border [&_pre]:border-slate-800 [&_pre]:overflow-x-auto [&_pre]:text-sm
                            [&_img]:my-8 [&_img]:w-full [&_img]:h-auto [&_img]:max-h-[480px] [&_img]:object-contain [&_img]:rounded-2xl [&_img]:border [&_img]:border-slate-800"
                            dangerouslySetInnerHTML={{ __html: cleanContent }}
                        />
                    </div>
                </article>
            </main>

            <footer
                role="contentinfo"
                className="border-t border-slate-800/80 py-8 px-6 text-center text-xs text-slate-400 bg-[#0B0F19]"
            >
                <p>
                    &copy; {new Date().getFullYear()} BlogEditor. Built for speed, accessibility, and precision.
                </p>
            </footer>
        </div>
    );
}