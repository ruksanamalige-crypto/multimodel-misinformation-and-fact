import { AlertTriangle, CheckCircle2, HelpCircle, XCircle } from 'lucide-react';
import type { VerdictType } from '../types/verification.ts';

export function getVerdictStyle(verdict: VerdictType | string | null | undefined) {
  switch (verdict) {
    case 'TRUE':
      return {
        label: 'TRUE',
        textClass: 'text-emerald-700',
        bgClass: 'bg-emerald-50 border-emerald-200',
        hex: '#16A34A',
        Icon: CheckCircle2,
      };
    case 'MISLEADING':
      return {
        label: 'MISLEADING',
        textClass: 'text-amber-700',
        bgClass: 'bg-amber-50 border-amber-200',
        hex: '#D97706',
        Icon: AlertTriangle,
      };
    case 'FALSE':
      return {
        label: 'FALSE',
        textClass: 'text-red-700',
        bgClass: 'bg-red-50 border-red-200',
        hex: '#DC2626',
        Icon: XCircle,
      };
    default:
      return {
        label: 'INSUFFICIENT_EVIDENCE',
        textClass: 'text-slate-600',
        bgClass: 'bg-slate-100 border-slate-200',
        hex: '#64748B',
        Icon: HelpCircle,
      };
  }
}

export function VerdictIndicator({
  verdict,
  size = 'md',
}: {
  verdict: VerdictType | string | null | undefined;
  size?: 'sm' | 'md' | 'lg';
}) {
  const style = getVerdictStyle(verdict);
  const Icon = style.Icon;
  const iconSize = size === 'lg' ? 'w-5 h-5' : 'w-4 h-4';
  const textSize =
    size === 'lg' ? 'text-base font-semibold' : size === 'sm' ? 'text-xs font-semibold' : 'text-sm font-semibold';

  return (
    <span className={`inline-flex items-center gap-1.5 ${style.textClass} ${textSize} whitespace-nowrap`}>
      <Icon className={iconSize} aria-hidden="true" />
      <span>{style.label}</span>
    </span>
  );
}
