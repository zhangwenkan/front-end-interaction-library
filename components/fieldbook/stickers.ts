export type StickerSeed = {
  id: string;
  name: string;
  url: string;
};

export const STICKER_SEEDS: StickerSeed[] = [
  {
    id: "great-buddha",
    name: "Great Buddha at Kōtoku-in",
    url: "/fieldbook/stickers/great-buddha.png",
  },
  {
    id: "meiji-jingu",
    name: "Meiji Jingu",
    url: "/fieldbook/stickers/meiji-jingu.png",
  },
  {
    id: "tokyo-tower",
    name: "Tokyo Tower",
    url: "/fieldbook/stickers/tokyo-tower.png",
  },
];

export const MAX_STICKERS = 20;
