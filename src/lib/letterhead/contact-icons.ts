/** Small contact icons (address, email, website, phone) used by the Emblem layout on screen, in PDF and in Word. */

export type ContactIcon = "address" | "email" | "web" | "phone";

const GLYPHS: Record<ContactIcon, string> = {
  address:
    '<path d="M12 5.2a4.6 4.6 0 0 0-4.6 4.6c0 3.3 4.6 8.4 4.6 8.4s4.6-5.1 4.6-8.4A4.6 4.6 0 0 0 12 5.2Zm0 6.4a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6Z" fill="#fff"/>',
  email:
    '<rect x="6" y="7.6" width="12" height="8.8" rx="1.3" fill="none" stroke="#fff" stroke-width="1.6"/><path d="m6.6 8.4 5.4 4.2 5.4-4.2" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>',
  web:
    '<circle cx="12" cy="12" r="5.8" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M6.2 12h11.6M12 6.2c1.8 1.7 2.6 3.6 2.6 5.8s-.8 4.1-2.6 5.8c-1.8-1.7-2.6-3.6-2.6-5.8s.8-4.1 2.6-5.8Z" fill="none" stroke="#fff" stroke-width="1.3"/>',
  phone:
    '<path d="M9.3 6.4c.4-.3 1-.2 1.3.2l1.2 1.9c.2.4.2.9-.2 1.2l-.9.8c.6 1.3 1.6 2.3 2.9 2.9l.8-.9c.3-.4.8-.4 1.2-.2l1.9 1.2c.4.3.5.9.2 1.3l-.8 1.1c-.5.6-1.3.9-2 .7-3.2-.9-5.7-3.4-6.6-6.6-.2-.7.1-1.5.7-2Z" fill="#fff"/>',
};

/** A filled circle in the brand colour with a white glyph, as a standalone SVG string. */
export function contactIconSvg(kind: ContactIcon, color: string): string {
  const fill = /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : "#1b2733";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="11" fill="${fill}"/>${GLYPHS[kind]}</svg>`;
}

export function contactIconDataUrl(kind: ContactIcon, color: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(contactIconSvg(kind, color))}`;
}

/** Font size for the Emblem company name, so long legal names still sit on one or two lines. */
export function emblemNameSize(name: string): number {
  const n = name.trim().length;
  if (n <= 22) return 25;
  if (n <= 30) return 22;
  if (n <= 40) return 19;
  return 16;
}
