import SubscriptionDetailPage from "./SubscriptionDetailClient";

export const dynamic = 'force-static';

export async function generateStaticParams() {
  return [{ id: 'placeholder' }];
}

export default function Page() {
  return <SubscriptionDetailPage />;
}
