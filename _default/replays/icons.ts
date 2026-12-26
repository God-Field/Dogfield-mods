const icon = (path: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="${path}"/></svg>`;

export const PLAY_ICON = icon('M8 5v14l11-7z');
export const PAUSE_ICON = icon('M6 19h4V5H6v14zm8-14v14h4V5h-4z');
export const PREVIOUS_ICON = icon('M6 6h2v12H6zm3.5 6 8.5 6V6z');
export const NEXT_ICON = icon('m6 18 8.5-6L6 6v12zM16 6v12h2V6h-2z');
export const DOWNLOAD_ICON = icon('M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z');
