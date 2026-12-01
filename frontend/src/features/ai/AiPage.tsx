import { RefreshCw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ISSUE_TYPE_LABEL, SHOP_LABOR_RATE, type IssueType } from '@apex/shared';
import { useBriefing, useJobSuggestion } from '../../api/resources';
import { PageHeader } from '../../components/PageHeader';
import { APPS } from '../../components/status';
import { Badge, Button, ErrorNote, Loading, Panel, Select } from '../../components/ui';
import { formatMoney, formatTime } from '../../lib/format';
import { ISSUE_OPTIONS } from '../shared/options';

export function AiPage() {
  const briefing = useBriefing();
  const [issue, setIssue] = useState<IssueType>('brakes');
  const suggestion = useJobSuggestion(issue);
  const Icon = APPS.ai.icon;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        icon={<Icon className="size-5" />}
        title="Apex AI"
        description={<>Operational briefings and job estimates. <Badge tone="amber" className="ml-1">Simulated — rule-based, no LLM connected</Badge></>}
      />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        <Panel
          className="lg:col-span-3"
          title="Shift briefing"
          actions={<Button size="sm" variant="ghost" icon={<RefreshCw className="size-3.5" />} onClick={() => briefing.refetch()}>Refresh</Button>}
        >
          {briefing.isPending ? (
            <Loading />
          ) : briefing.error ? (
            <div className="p-4"><ErrorNote error={briefing.error} /></div>
          ) : (
            <div className="p-4">
              <p className="text-lg font-medium">{briefing.data.headline}</p>
              <p className="text-xs text-faint">Generated {formatTime(briefing.data.generatedAt)}</p>
              <ul className="mt-4 flex flex-col divide-y divide-line">
                {briefing.data.bullets.map((b, i) => {
                  const AppIcon = APPS[b.app].icon;
                  return (
                    <li key={i} className="flex gap-3 py-3">
                      <AppIcon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                      <div className="text-sm">
                        <p>{b.text}</p>
                        {b.href && <Link to={b.href} className="text-xs text-brand-strong hover:underline">Open in {APPS[b.app].name}</Link>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </Panel>

        <Panel className="lg:col-span-2" title="Job estimate" bodyClassName="p-4 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-[13px] text-muted">
            Issue type
            <Select value={issue} onChange={(e) => setIssue(e.target.value as IssueType)}>
              {ISSUE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </label>
          {suggestion.data && (
            <div className="flex flex-col gap-3 text-sm">
              <p className="flex items-start gap-2 text-muted"><Sparkles className="mt-0.5 size-4 text-brand-strong" aria-hidden />{suggestion.data.reason}</p>
              <div className="flex justify-between"><span>{suggestion.data.laborDescription}</span><span className="tabular">{suggestion.data.laborHours} h · {formatMoney(suggestion.data.laborHours * SHOP_LABOR_RATE)}</span></div>
              {suggestion.data.parts.map((p) => (
                <div key={p.partId} className="flex justify-between gap-2">
                  <span className="min-w-0 truncate"><span className="ident">{p.partNumber}</span> × {p.quantity}</span>
                  <span className="tabular">{formatMoney(p.quantity * p.unitPrice)}</span>
                </div>
              ))}
              <p className="border-t border-line pt-2 text-xs text-faint">Used to pre-fill work orders when OTR or Rail hands a {ISSUE_TYPE_LABEL[issue].toLowerCase()} job to the shop.</p>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
