import type { EstimateItem } from '@/lib/estimate';
import { editDesignUrl } from '@/lib/editor-links';

export default function DesignLink({ item }: { item: EstimateItem }) {
  return item.design ? <a href={editDesignUrl(item.id)} aria-label={'Редактировать макет: ' + item.title}>Редактировать макет</a> : null;
}

