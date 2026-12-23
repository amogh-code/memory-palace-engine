/** The eight room shapes, as small drawings. */
import type { RoomKind } from '../arch/rooms';

export const SHAPES: Record<RoomKind, [string, string, string]> = {
  stepwell: ['steps in order', '#4a78cc', '<path d="M4 10h10v10h10v10h10v10h10v12h12M4 10v42h52"/>'],
  rotunda: ['a cycle', '#1f8f86', '<circle cx="30" cy="30" r="22"/><circle cx="30" cy="30" r="8"/><path d="M30 2l6 6-6 6"/>'],
  mirror: ['a comparison', '#9565b0', '<path d="M30 6v48M6 50V26c0-9 6-10 9-15 3 5 9 6 9 15v24zM36 50V26c0-9 6-10 9-15 3 5 9 6 9 15v24z"/>'],
  garden: ['kinds and parts', '#2f8557', '<path d="M6 6h20v20H6zM34 6h20v20H34zM6 34h20v20H6zM34 34h20v20H34z"/>'],
  cascade: ['cause and effect', '#cf5d45', '<path d="M4 12h16c0 14 4 12 4 12h12c0 14 4 12 4 12h16M12 20c0 14 0 30 0 34M30 32v22M48 44v10"/>'],
  gallery: ['dates', '#b87a10', '<path d="M4 46h52M8 46V24a5 5 0 0 1 10 0v22M24 46V24a5 5 0 0 1 10 0v22M46 46V24a5 5 0 0 1 10 0v22"/>'],
  kiosk: ['one big idea', '#d6246e', '<path d="M10 54V30M50 54V30M6 30h48M12 30C12 16 24 14 30 5c6 9 18 11 18 25M4 54h52"/>'],
  hall: ['several facts', '#5b6b7a', '<path d="M6 54h48M6 12h48M12 12v42M24 12v42M36 12v42M48 12v42"/>'],
};
export const icon = (body: string) => `<svg viewBox="0 0 60 60" aria-hidden="true">${body}</svg>`;
