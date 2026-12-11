import { DynamicIcon, iconNames, type IconName } from 'lucide-react/dynamic';
import { Circle } from 'lucide-react';

const KNOWN = new Set<string>(iconNames);

/** Loaded lazily (see MenuIcon): lucide's name -> import map is ~150 kB and not needed for first paint. */
export default function LucideByName({ name, className }: { name: string | null; className: string }) {
  if (!name || !KNOWN.has(name)) return <Circle className={className} aria-hidden strokeWidth={1.5} />;
  return (
    <DynamicIcon
      name={name as IconName}
      className={className}
      aria-hidden
      fallback={() => <span className={`inline-block ${className}`} />}
    />
  );
}
