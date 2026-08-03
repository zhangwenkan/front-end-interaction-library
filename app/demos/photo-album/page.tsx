import { PhotoAlbum } from "@/components/photo-album";
import { getAlbumSources } from "@/lib/photo-albums";

export default function PhotoAlbumDemoPage() {
  return <PhotoAlbum albums={getAlbumSources()} />;
}
