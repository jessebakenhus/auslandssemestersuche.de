// Kursabgleich (matching/): ohne PUBLIC_ABGLEICH_URL ist er aus und die Seite überträgt nichts.
export const ABGLEICH_URL = import.meta.env.PUBLIC_ABGLEICH_URL || "";
export const CSP = `default-src 'self'; img-src 'self' data:${ABGLEICH_URL && `; connect-src 'self' ${new URL(ABGLEICH_URL).origin}`}`;
