import { useState, type FormEvent } from 'react';
import { CalendarClock, Lock } from 'lucide-react';
import { Button } from '../ui/Button';
import { formatTimeControl, PRESETS, type TimeControl } from '../../lib/online';
import { FORMAT_INFO, toLocalInput, type TournamentFormat } from '../../lib/tournaments';

export interface TournamentFormValues {
  name: string;
  format: TournamentFormat;
  timeControl: TimeControl;
  rounds: number;
  durationMinutes: number;
  maxPlayers: number;
  password: string;
  startsAt: string | null; // ISO
  roundBreakSeconds: number;
  description: string;
  joinAsPlayer: boolean;
}

const inputClass = 'h-10 w-full rounded-lg border border-white/10 bg-bg-dark px-3 text-sm text-white outline-none transition placeholder:text-[#666] focus:border-brand-primary/70';
const labelClass = 'mb-1 block text-xs font-semibold text-[#aaa]';

export function defaultTournamentValues(): TournamentFormValues {
  return {
    name: '',
    format: 'swiss',
    timeControl: { initial: 300, increment: 3 },
    rounds: 5,
    durationMinutes: 30,
    maxPlayers: 32,
    password: '',
    startsAt: null,
    roundBreakSeconds: 15,
    description: '',
    joinAsPlayer: true,
  };
}

/**
 * Create / edit form. In edit mode the format cannot change and the password
 * field is only sent when "đổi mật khẩu" is ticked.
 */
export default function TournamentForm({
  initial,
  mode,
  hasPassword = false,
  submitting,
  onSubmit,
  onCancel,
}: {
  initial: TournamentFormValues;
  mode: 'create' | 'edit';
  hasPassword?: boolean;
  submitting: boolean;
  onSubmit: (values: TournamentFormValues, options: { changePassword: boolean }) => void;
  onCancel?: () => void;
}) {
  const [values, setValues] = useState(initial);
  const [customTime, setCustomTime] = useState(!PRESETS.some((p) => p.initial === initial.timeControl.initial && p.increment === initial.timeControl.increment));
  const [scheduled, setScheduled] = useState(Boolean(initial.startsAt));
  const [changePassword, setChangePassword] = useState(mode === 'create');
  const set = <K extends keyof TournamentFormValues>(key: K, value: TournamentFormValues[K]) => setValues((v) => ({ ...v, [key]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit({ ...values, startsAt: scheduled && values.startsAt ? new Date(values.startsAt).toISOString() : null }, { changePassword });
  };

  const rrMax = 20;
  return (
    <form onSubmit={submit} className="grid gap-4">
      <div>
        <label className={labelClass} htmlFor="t-name">Tên giải</label>
        <input id="t-name" required minLength={3} maxLength={60} value={values.name} onChange={(e) => set('name', e.target.value)} placeholder="VD: Giải cờ nhanh CLB tháng 12" className={inputClass} />
      </div>

      {mode === 'create' && (
        <fieldset>
          <legend className={labelClass}>Thể thức</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {(Object.keys(FORMAT_INFO) as TournamentFormat[]).map((format) => (
              <label key={format} className={`cursor-pointer rounded-xl border p-3 transition ${values.format === format ? 'border-brand-primary bg-brand-primary/10' : 'border-white/10 bg-bg-sunken hover:border-white/20'}`}>
                <input type="radio" name="format" value={format} checked={values.format === format} onChange={() => { set('format', format); if (format === 'round_robin') { set('rounds', 1); set('maxPlayers', Math.min(values.maxPlayers, 10)); } if (format === 'swiss') set('rounds', 5); }} className="sr-only" />
                <div className="text-sm font-bold text-white">{FORMAT_INFO[format].label}</div>
                <div className="mt-1 text-[11px] leading-snug text-[#999]">{FORMAT_INFO[format].description}</div>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div>
        <span className={labelClass}>Thời gian mỗi ván</span>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((tc) => {
            const active = !customTime && tc.initial === values.timeControl.initial && tc.increment === values.timeControl.increment;
            return <button key={`${tc.initial}+${tc.increment}`} type="button" onClick={() => { setCustomTime(false); set('timeControl', tc); }} className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${active ? 'border-brand-primary bg-brand-primary/15 text-[#b7d798]' : 'border-white/10 bg-bg-sunken text-[#ccc] hover:border-white/20'}`}>{formatTimeControl(tc)}</button>;
          })}
          <button type="button" onClick={() => setCustomTime(true)} className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${customTime ? 'border-brand-primary bg-brand-primary/15 text-[#b7d798]' : 'border-white/10 bg-bg-sunken text-[#ccc] hover:border-white/20'}`}>Tùy chỉnh</button>
        </div>
        {customTime && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-xs text-[#999]">Phút mỗi bên
              <input type="number" min={0.5} max={180} step={0.5} value={values.timeControl.initial / 60} onChange={(e) => set('timeControl', { ...values.timeControl, initial: Math.round(Number(e.target.value) * 60) })} className={`${inputClass} mt-1`} />
            </label>
            <label className="text-xs text-[#999]">Giây cộng mỗi nước
              <input type="number" min={0} max={180} value={values.timeControl.increment} onChange={(e) => set('timeControl', { ...values.timeControl, increment: Math.round(Number(e.target.value)) })} className={`${inputClass} mt-1`} />
            </label>
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {values.format === 'swiss' && (
          <label className="text-xs font-semibold text-[#aaa]">Số vòng đấu
            <input type="number" min={1} max={15} value={values.rounds} onChange={(e) => set('rounds', Number(e.target.value))} className={`${inputClass} mt-1`} />
          </label>
        )}
        {values.format === 'round_robin' && (
          <label className="text-xs font-semibold text-[#aaa]">Số lượt (mỗi cặp gặp nhau)
            <select value={values.rounds} onChange={(e) => set('rounds', Number(e.target.value))} className={`${inputClass} mt-1`}>
              <option value={1}>1 lượt</option>
              <option value={2}>2 lượt (lượt đi, lượt về đổi màu)</option>
              <option value={3}>3 lượt</option>
              <option value={4}>4 lượt</option>
            </select>
          </label>
        )}
        {values.format === 'arena' && (
          <label className="text-xs font-semibold text-[#aaa]">Thời lượng giải (phút)
            <input type="number" min={5} max={300} value={values.durationMinutes} onChange={(e) => set('durationMinutes', Number(e.target.value))} className={`${inputClass} mt-1`} />
          </label>
        )}
        <label className="text-xs font-semibold text-[#aaa]">Số người tối đa
          <input type="number" min={2} max={values.format === 'round_robin' ? rrMax : 200} value={values.maxPlayers} onChange={(e) => set('maxPlayers', Number(e.target.value))} className={`${inputClass} mt-1`} />
        </label>
        {values.format !== 'arena' && (
          <label className="text-xs font-semibold text-[#aaa]">Nghỉ giữa các vòng (giây)
            <input type="number" min={5} max={600} value={values.roundBreakSeconds} onChange={(e) => set('roundBreakSeconds', Number(e.target.value))} className={`${inputClass} mt-1`} />
          </label>
        )}
      </div>

      <div className="rounded-xl border border-white/10 bg-bg-sunken p-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#aaa]"><CalendarClock size={15} /> Giờ bắt đầu</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={() => setScheduled(false)} className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${!scheduled ? 'border-brand-primary bg-brand-primary/15 text-[#b7d798]' : 'border-white/10 text-[#ccc]'}`}>Chủ giải bấm bắt đầu</button>
          <button type="button" onClick={() => { setScheduled(true); if (!values.startsAt) set('startsAt', toLocalInput(Date.now() + 15 * 60_000)); }} className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${scheduled ? 'border-brand-primary bg-brand-primary/15 text-[#b7d798]' : 'border-white/10 text-[#ccc]'}`}>Hẹn giờ tự bắt đầu</button>
        </div>
        {scheduled && <input type="datetime-local" required value={values.startsAt ?? ''} onChange={(e) => set('startsAt', e.target.value)} className={`${inputClass} mt-2`} />}
        <p className="mt-2 text-[11px] text-[#777]">Dù hẹn giờ, chủ giải vẫn có thể bấm "Bắt đầu ngay" hoặc đổi giờ trước khi giải bắt đầu.</p>
      </div>

      <div>
        <label className={labelClass} htmlFor="t-pass"><Lock size={12} className="mr-1 inline" />Mật khẩu vào giải (để trống nếu công khai)</label>
        {mode === 'edit' && (
          <label className="mb-1.5 flex items-center gap-2 text-xs text-[#aaa]">
            <input type="checkbox" checked={changePassword} onChange={(e) => setChangePassword(e.target.checked)} className="accent-brand-primary" />
            Đổi mật khẩu {hasPassword ? '(đang có mật khẩu)' : '(đang công khai)'}
          </label>
        )}
        {changePassword && <input id="t-pass" type="text" autoComplete="off" maxLength={50} value={values.password} onChange={(e) => set('password', e.target.value)} placeholder="Mọi người thấy tên giải, nhưng cần mật khẩu để vào" className={inputClass} />}
      </div>

      <div>
        <label className={labelClass} htmlFor="t-desc">Mô tả (không bắt buộc)</label>
        <textarea id="t-desc" maxLength={500} rows={2} value={values.description} onChange={(e) => set('description', e.target.value)} placeholder="Luật riêng, giải thưởng, nhóm chat…" className="w-full rounded-lg border border-white/10 bg-bg-dark px-3 py-2 text-sm text-white outline-none placeholder:text-[#666] focus:border-brand-primary/70" />
      </div>

      {mode === 'create' && (
        <label className="flex items-center gap-2 text-sm text-[#ccc]">
          <input type="checkbox" checked={values.joinAsPlayer} onChange={(e) => set('joinAsPlayer', e.target.checked)} className="h-4 w-4 accent-brand-primary" />
          Tôi cũng tham gia thi đấu
        </label>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Hủy</Button>}
        <Button type="submit" variant="primary" loading={submitting}>{mode === 'create' ? 'Tạo giải đấu' : 'Lưu thay đổi'}</Button>
      </div>
    </form>
  );
}
