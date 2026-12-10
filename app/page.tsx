import { App } from "@/components/App";
import { loadCatalog } from "@/lib/catalog";

// The catalog is read from data/ when the site is built, so the page is static
// and the picker runs entirely on the phone.
export default function Home() {
  return <App catalog={loadCatalog()} />;
}
