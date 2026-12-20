import type { Metadata } from 'next';
import { socialMeta } from '@/lib/og-meta';
import AddProtocolForm from '@/components/AddProtocolForm';
import { SITE_NAME, SITE_URL } from '@/lib/constants';

export const metadata: Metadata = {
  title: 'Add a Solana Privacy Protocol',
  description: `Suggest a Solana privacy protocol to list on ${SITE_NAME}.`,
  alternates: { canonical: `${SITE_URL}/add` },
  ...socialMeta({
    title: 'Add a Solana Privacy Protocol',
    description: `Suggest a Solana privacy protocol to list on ${SITE_NAME}.`,
    url: `${SITE_URL}/add`,
  }),
};

export default function AddProtocolPage() {
  return <AddProtocolForm />;
}
