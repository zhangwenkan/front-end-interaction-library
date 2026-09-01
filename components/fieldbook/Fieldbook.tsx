"use client";

import { STICKER_SEEDS } from "./stickers";
import { SPREAD_SEEDS } from "./spreads";
import { FieldbookViewer } from "./viewer/FieldbookViewer";

export function Fieldbook() {
  return (
    <FieldbookViewer
      spreads={SPREAD_SEEDS}
      stickers={STICKER_SEEDS.map((s) => ({
        id: s.id,
        url: s.url,
        width: 1024,
        height: 1536,
      }))}
      coverStickers={[]}
    />
  );
}
