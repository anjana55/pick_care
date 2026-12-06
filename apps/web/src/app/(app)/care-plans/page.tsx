import { redirect } from 'next/navigation';

/** Care plan templates now live in Settings (Settings > Care > Care plan templates). */
export default function CarePlansRedirect() {
  redirect('/settings/care-plans');
}
