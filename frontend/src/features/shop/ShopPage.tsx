import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/PageHeader';
import { APPS } from '../../components/status';
import { Tabs } from '../../components/ui';
import { PartsInventory } from './PartsInventory';
import { WorkOrdersList } from './WorkOrdersList';

type Tab = 'work-orders' | 'parts';

export function ShopPage() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'parts' ? 'parts' : 'work-orders';
  const Icon = APPS.shop.icon;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader icon={<Icon className="size-5" />} title="Apex Shop" description="Work orders, part items and inventory." />
      <Tabs<Tab>
        value={tab}
        onChange={(t) => setParams(t === 'parts' ? { tab: 'parts' } : {})}
        items={[
          { value: 'work-orders', label: 'Work orders' },
          { value: 'parts', label: 'Parts inventory' },
        ]}
      />
      {tab === 'work-orders' ? <WorkOrdersList /> : <PartsInventory />}
    </div>
  );
}
