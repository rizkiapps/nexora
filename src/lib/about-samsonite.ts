import content from "@/content/about-samsonite.json";

/** "About Samsonite" brand-knowledge document, converted from the Word file in public/docs. */
export type AboutBlock =
  | { type: "h1" | "h2" | "h3" | "p" | "li"; text: string; href?: string }
  | { type: "table"; rows: string[][] };

const all = content as AboutBlock[];

/** The first lines of the Word file are its cover; everything from the first heading on is the body. */
const firstHeading = all.findIndex((b) => b.type === "h1");
export const ABOUT_COVER = all.slice(0, firstHeading).filter((b): b is Extract<AboutBlock, { text: string }> => "text" in b).map((b) => b.text);
export const ABOUT_BODY = all.slice(firstHeading);
export const anchorOf = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
export const ABOUT_DOCX = "/docs/about-samsonite.docx";
