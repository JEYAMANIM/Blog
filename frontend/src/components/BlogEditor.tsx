import { useEffect, useRef, useState } from "react";
import ReactQuill from "react-quill-new";
import "react-quill-new/dist/quill.snow.css";
import { API_URL } from "../config";

interface Blog {
    id: string;
    title: string;
    description: string;
    content: string;
    image_url: string;
}

const quillModules = {
    toolbar: [
        [{ header: [2, 3, false] }],
        ["bold", "italic", "underline"],
        [{ list: "ordered" }, { list: "bullet" }],
        ["clean"],
    ],
};

const EMPTY_FORM = {
    title: "",
    description: "",
    content: "",
    image_url: "",
};

export default function BlogEditor() {
    const [formData, setFormData] = useState(EMPTY_FORM);
    const [blogs, setBlogs] = useState<Blog[]>([]);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [isLoadingBlogs, setIsLoadingBlogs] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const clearFileInput = () => {
        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
    };

    // GET: Fetch all blogs
    const fetchBlogs = async () => {
        setIsLoadingBlogs(true);
        try {
            const response = await fetch(`${API_URL}/blogs/?skip=0&limit=50`);
            if (!response.ok) throw new Error("Failed to fetch blogs");
            const data = await response.json();
            setBlogs(data);
        } catch (error) {
            console.error("Error fetching blogs:", error);
            alert("Failed to load blog posts.");
        } finally {
            setIsLoadingBlogs(false);
        }
    };

    useEffect(() => {
        fetchBlogs();
    }, []);

    // Upload hero image
    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsUploading(true);
        const uploadData = new FormData();
        uploadData.append("file", file);

        try {
            const response = await fetch(`${API_URL}/upload-image/`, {
                method: "POST",
                body: uploadData,
            });

            if (!response.ok) {
                throw new Error(`Upload failed with status ${response.status}`);
            }

            const data = await response.json();
            setFormData((prev) => ({ ...prev, image_url: data.image_url }));
        } catch (error) {
            console.error("Error uploading image:", error);
            alert("Image upload failed");
        } finally {
            setIsUploading(false);
            clearFileInput();
        }
    };

    // POST (create) or PUT (update)
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);

        const isEditing = editingId !== null;
        const url = isEditing ? `${API_URL}/blogs/${editingId}` : `${API_URL}/blogs/`;
        const method = isEditing ? "PUT" : "POST";

        try {
            const response = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(formData),
            });

            if (response.ok) {
                const savedData = await response.json();
                alert(
                    isEditing
                        ? `Blog updated successfully! (ID: ${savedData.id})`
                        : `Blog published successfully! (ID: ${savedData.id})`
                );
                setFormData(EMPTY_FORM);
                setEditingId(null);
                clearFileInput();
                fetchBlogs();
            } else {
                alert(isEditing ? "Failed to update blog." : "Failed to publish blog.");
            }
        } catch (error) {
            console.error("Error saving blog:", error);
            alert("Network error while saving blog.");
        } finally {
            setIsSaving(false);
        }
    };

    // Load selected blog into the editor for editing (PUT)
    const handleEdit = (blog: Blog) => {
        setEditingId(blog.id);
        setFormData({
            title: blog.title,
            description: blog.description,
            content: blog.content,
            image_url: blog.image_url || "",
        });
        clearFileInput();
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const handleCancelEdit = () => {
        setEditingId(null);
        setFormData(EMPTY_FORM);
        clearFileInput();
    };

    // DELETE: Remove a blog post
    const handleDelete = async (blogId: string, title: string) => {
        const confirmed = window.confirm(`Delete "${title}"? This cannot be undone.`);
        if (!confirmed) return;

        try {
            const response = await fetch(`${API_URL}/blogs/${blogId}`, {
                method: "DELETE",
            });

            if (response.ok) {
                if (editingId === blogId) {
                    handleCancelEdit();
                }
                setBlogs((prev) => prev.filter((b) => b.id !== blogId));
            } else {
                alert("Failed to delete blog post.");
            }
        } catch (error) {
            console.error("Error deleting blog:", error);
            alert("Network error while deleting blog.");
        }
    };

    return (
        <div className="max-w-4xl mx-auto p-6 sm:p-8 mt-10 mb-16 space-y-10 text-gray-900">
            {/* Create / Edit Form */}
            <div className="p-8 bg-white rounded-2xl border border-gray-200 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
                    <div>
                        <h2 className="text-3xl font-bold text-gray-900">
                            {editingId ? "Edit Post" : "Create New Post"}
                        </h2>
                        {editingId && (
                            <p className="text-xs text-purple-600 font-medium mt-1">
                                Editing ID: {editingId} (PUT)
                            </p>
                        )}
                    </div>

                    {editingId && (
                        <button
                            type="button"
                            onClick={handleCancelEdit}
                            className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-sm font-semibold transition-colors cursor-pointer"
                        >
                            Cancel Edit
                        </button>
                    )}
                </div>

                <form onSubmit={handleSubmit} className="space-y-5">
                    <input
                        type="text"
                        placeholder="Main Blog Title"
                        value={formData.title}
                        onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                        className="w-full p-4 rounded-xl border border-gray-300 bg-white text-gray-900 placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500 outline-none font-bold text-lg"
                        required
                    />

                    <textarea
                        placeholder="Write a few lines describing this blog post..."
                        rows={3}
                        value={formData.description}
                        onChange={(e) =>
                            setFormData({ ...formData, description: e.target.value })
                        }
                        className="w-full p-4 rounded-xl border border-gray-300 bg-white text-gray-900 placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
                        required
                    />

                    <div className="w-full p-4 rounded-xl border border-gray-300 bg-white text-gray-900">
                        <label className="block text-sm text-gray-600 mb-2 font-semibold">
                            Upload Hero Image
                        </label>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleImageUpload}
                            className="w-full text-gray-700 outline-none file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 transition-all cursor-pointer"
                        />
                        {isUploading && (
                            <p className="text-sm text-blue-600 mt-2 font-medium">
                                Uploading to server...
                            </p>
                        )}
                        {formData.image_url && (
                            <div className="mt-3 space-y-2">
                                <p className="text-sm text-green-600 font-medium break-all">
                                    Image attached: {formData.image_url}
                                </p>
                                <img
                                    key={formData.image_url}
                                    src={formData.image_url}
                                    alt="Hero preview"
                                    className="h-32 w-52 object-cover rounded-xl border border-gray-200"
                                />
                            </div>
                        )}
                    </div>

                    <div className="bg-white text-gray-900 rounded-xl overflow-hidden border border-gray-300 [&_.ql-editor]:text-gray-900 [&_.ql-editor_*]:!text-gray-900 [&_.ql-editor.ql-blank::before]:!text-gray-400">
                        <ReactQuill
                            theme="snow"
                            modules={quillModules}
                            value={formData.content}
                            onChange={(content) => setFormData({ ...formData, content })}
                            className="h-72 mb-12 text-gray-900"
                            placeholder="Write your subtitles (using H2/H3 in the toolbar) and paragraphs here..."
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={isUploading || isSaving}
                        className={`w-full text-white font-bold py-4 rounded-xl transition-colors shadow-md hover:shadow-lg cursor-pointer ${editingId
                            ? "bg-purple-600 hover:bg-purple-700 disabled:bg-purple-400"
                            : "bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400"
                            }`}
                    >
                        {isUploading
                            ? "Waiting for image upload..."
                            : isSaving
                                ? "Saving..."
                                : editingId
                                    ? "Update Post (PUT)"
                                    : "Publish Post (POST)"}
                    </button>
                </form>
            </div>

            {/* Manage Existing Posts (GET, Edit/PUT, DELETE) */}
            <div className="p-8 bg-white rounded-2xl border border-gray-200 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                    <div>
                        <h3 className="text-2xl font-bold text-gray-900">Manage Posts</h3>
                        <p className="text-sm text-gray-500">
                            {blogs.length} {blogs.length === 1 ? "post" : "posts"} in database
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={fetchBlogs}
                        disabled={isLoadingBlogs}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-sm font-semibold transition-colors cursor-pointer"
                    >
                        {isLoadingBlogs ? "Loading..." : "Refresh Posts (GET)"}
                    </button>
                </div>

                {isLoadingBlogs ? (
                    <p className="text-sm text-gray-500 py-6 text-center">
                        Fetching posts from server...
                    </p>
                ) : blogs.length === 0 ? (
                    <p className="text-sm text-gray-500 py-6 text-center">
                        No blog posts found yet.
                    </p>
                ) : (
                    <div className="space-y-4">
                        {blogs.map((blog) => (
                            <div
                                key={blog.id}
                                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border transition-colors ${editingId === blog.id
                                    ? "border-purple-400 bg-purple-50/50"
                                    : "border-gray-200 hover:border-gray-300"
                                    }`}
                            >
                                <div className="min-w-0 flex-1">
                                    <h4 className="font-bold text-gray-900 truncate">
                                        {blog.title}
                                    </h4>
                                    <p className="text-xs text-gray-600 line-clamp-1 mt-0.5">
                                        {blog.description}
                                    </p>
                                    <span className="text-[11px] font-mono text-gray-500">
                                        ID: {blog.id}
                                    </span>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => handleEdit(blog)}
                                        className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition-colors cursor-pointer"
                                    >
                                        Edit (PUT)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleDelete(blog.id, blog.title)}
                                        className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors cursor-pointer"
                                    >
                                        Delete
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}