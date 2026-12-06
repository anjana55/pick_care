import { redirect } from 'next/navigation';

/** Old address of one template: it now opens in Settings. */
export default async function CarePlanRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/settings/care-plans/${encodeURIComponent(id)}`);
}
