import { Suspense } from "react";
import ImportDetailClient from "./ImportDetailClient";

export const dynamic = "force-static";

export async function generateStaticParams() {
  return [{ id: "placeholder" }];
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <ImportDetailClient />
    </Suspense>
  );
}
