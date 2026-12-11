import type { CSSProperties, ReactNode } from 'react';
import { ChartNoAxesColumnIncreasing, Earth, Sprout } from 'lucide-react';
import logoMark from '@/assets/logo-mark.png';
import { Leaf, SunriseField } from '@/components/auth/AuthDecor';
import { config } from '@/lib/config';

/**
 * The background photo. Put a sunrise-over-the-fields photo at src/assets/login-bg.jpg (or .jpeg,
 * .png, .webp) and it is used automatically; until then a painted field stands in for it.
 */
const PHOTOS = import.meta.glob<string>('../../assets/login-bg.{jpg,jpeg,png,webp}', { eager: true, import: 'default' });
const PHOTO = Object.values(PHOTOS)[0];

const FEATURES = [
  { icon: Sprout, label: ['Better', 'Soil Health'] },
  { icon: ChartNoAxesColumnIncreasing, label: ['Higher', 'Yield'] },
  { icon: Earth, label: ['A Greener', 'Future'] },
] as const;

/** Staggered entrance: each element rises in a little after the previous one. */
const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

/** Logo mark + "Soil Charger / Technology" + tagline. */
function Brand({ compact = false }: { compact?: boolean }) {
  const words = config.appName.split(' ');
  const last = words.length > 1 ? words.pop() : '';
  return (
    <div className="flex items-center gap-3 xl:gap-4">
      <img src={logoMark} alt="" className={compact ? 'h-12 w-auto' : 'h-12 w-auto xl:h-14'} />
      <div className="leading-tight">
        <p className={compact ? 'text-lg font-bold text-brand-800' : 'text-xl font-bold text-brand-800 xl:text-[1.35rem]'}>
          {words.join(' ')}
          <span className="block">{last}</span>
        </p>
        <p className={compact ? 'mt-1 text-xs font-medium text-slate-800' : 'mt-1 text-xs font-medium text-slate-800'}>
          Healthy Soil. Stronger Harvests.
        </p>
      </div>
    </div>
  );
}

/**
 * Sign-in, forgot-password and reset-password screens: a full-screen photo of fields at sunrise.
 * Left: brand, "Healthy soil. Stronger Harvests.", and three promises. Right: the form card, with
 * leaves on its corner. One screen, no scrolling. On phones the brand sits above the card.
 */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="relative h-dvh overflow-hidden bg-[#cfe6f0]">
      {/* ── Background photo ─────────────────────────────────────────────────── */}
      <div className="absolute inset-0" aria-hidden>
        {PHOTO ? (
          <>
            {/* The whole photo is always shown, never cropped. On wide screens it sits on a blurred copy of
                itself that fills whatever space the screen's shape leaves over (sky above, edges at the sides). */}
            <img src={PHOTO} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover blur-2xl max-lg:hidden" />
            <img src={PHOTO} alt="" className="h-full w-full object-cover object-center lg:hidden" />
            {/* Always the full width of the screen, resting on the bottom edge, so the field, the soil and
                both sides are never cut. On a screen taller than the photo, the blurred copy continues the
                sky above it (the top edge is feathered); on a wider one, only some plain sky goes past the top. */}
            <img
              src={PHOTO}
              alt=""
              className="absolute bottom-0 left-0 h-auto w-full [mask-image:linear-gradient(to_bottom,transparent,black_7%)] max-lg:hidden"
            />
          </>
        ) : (
          <SunriseField />
        )}
        {/* Keeps the headline readable over a bright sky, and the labels over the field. */}
        <div className="absolute inset-0 bg-gradient-to-r from-white/35 via-white/5 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/35 to-transparent" />
      </div>

      {/* ── Story (wide screens) ─────────────────────────────────────────────── */}
      <section
        className="absolute inset-y-0 left-0 hidden w-[58%] flex-col pt-[4.5dvh] pl-[5.5%] lg:flex"
        aria-label={`${config.appName} at a glance`}
      >
        <div className="auth-rise" style={delay(80)}>
          <Brand />
        </div>

        <h2
          className="auth-rise mt-[3.5dvh] text-[clamp(2rem,3.4vw,3.6rem)] leading-[1.05] font-extrabold tracking-tight"
          style={delay(200)}
        >
          <span className="block text-[#0d8a3f]">Healthy soil.</span>
          <span className="block text-accent-500 [text-shadow:0_1px_0_rgb(255_255_255/0.4)]">Stronger Harvests.</span>
        </h2>
        <p className="auth-rise mt-3 text-[clamp(0.95rem,1.25vw,1.2rem)] font-medium text-slate-900" style={delay(320)}>
          Smart Soil Solutions for a Greener Tomorrow
        </p>

        <ul className="auth-rise mt-[9dvh] flex gap-[2.4vw]" style={delay(460)}>
          {FEATURES.map(({ icon: Icon, label }) => (
            <li key={label[1]} className="flex flex-col items-center gap-2 text-center">
              <span className="flex size-[clamp(2.6rem,3.3vw,3.4rem)] items-center justify-center rounded-full bg-white/95 text-brand-600 shadow-lg ring-[3px] ring-white/40">
                <Icon className="size-[45%]" strokeWidth={2.25} aria-hidden />
              </span>
              <span className="rounded-lg bg-black/30 px-2 py-0.5 text-[clamp(0.75rem,0.95vw,0.9rem)] leading-tight font-semibold text-white backdrop-blur-sm [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]">
                {label[0]}
                <br />
                {label[1]}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* ── Form ─────────────────────────────────────────────────────────────── */}
      <main className="relative flex h-full flex-col items-center justify-center overflow-y-auto px-4 py-6 lg:items-end lg:pr-[5%]">
        <div className="auth-rise mb-6 rounded-2xl bg-white/85 px-4 py-3 backdrop-blur lg:hidden" style={delay(80)}>
          <Brand compact />
        </div>
        <div className="relative w-full max-w-[25rem] lg:w-[32vw] lg:max-w-[29rem]">
          {/* Leaves resting on the card's corner */}
          <div className="pointer-events-none absolute -top-[14%] -right-[9%] z-10 h-[34%] w-[34%] max-lg:hidden" aria-hidden>
            <Leaf className="auth-bob absolute top-[2%] right-[34%] w-[46%] -rotate-[8deg]" />
            <Leaf className="auth-bob absolute top-[30%] right-0 w-[50%] rotate-[58deg]" style={delay(900)} />
            <Leaf className="absolute top-[54%] right-[18%] w-[36%] rotate-[100deg]" />
          </div>
          <div className="auth-rise relative rounded-[1.75rem] bg-white shadow-2xl shadow-black/25 ring-1 ring-black/5" style={delay(250)}>
            <div className="px-[clamp(1.5rem,2.4vw,2.75rem)] pt-[clamp(1.75rem,5dvh,3.25rem)] pb-[clamp(1.5rem,4dvh,2.75rem)]">
              <div className="mb-[clamp(1.25rem,3.5dvh,2rem)] text-center">
                <h1 className="text-[clamp(1.75rem,2.2vw,2.25rem)] font-bold tracking-tight text-slate-900">{title}</h1>
                {subtitle && <p className="mt-1.5 text-sm text-slate-600">{subtitle}</p>}
              </div>
              {children}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
