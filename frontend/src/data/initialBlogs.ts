export interface Blog {
    id: number;
    slug: string;
    title: string;
    description: string;
    content?: string;
    image_url: string;
}

export const INITIAL_BLOGS: Blog[] = [];