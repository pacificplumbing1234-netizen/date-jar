import { App } from "@/components/App";
import { loadCatalog } from "@/lib/catalog";
import { linkingOn } from "@/lib/jar/store";

// The catalog is read from data/ when the site is built, so the page is static
// and the picker runs entirely on the phone. Linking two phones is offered only
// when this deployment has somewhere to keep a shared jar (lib/jar/store.ts).
export default function Home() {
  return <App catalog={loadCatalog()} linking={linkingOn()} />;
}
