"use client";

import { useEffect } from "react";
import { noteGstin } from "@/lib/books/gst-tab";

/** Tells the menu whether this company has a GST number, so it can leave the GST page out. Shows nothing. */
export function GstTab({ slug, registered }: { slug: string; registered: boolean }) {
  useEffect(() => noteGstin(slug, registered), [slug, registered]);
  return null;
}
