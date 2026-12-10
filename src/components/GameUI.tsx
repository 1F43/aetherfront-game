// Shared pointer highlights and press feedback for menu controls.

import type { ButtonHTMLAttributes, MouseEvent, PointerEvent, PropsWithChildren } from 'react';
import './controls.css';

export function GameButton({
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} type={type} className={`game-control ${className}`} />;
}

function control(target: EventTarget | null) {
  return target instanceof Element
    ? target.closest<HTMLElement>('.game-control, .front-difficulties label')
    : null;
}

export function GameUI({ children }: PropsWithChildren) {
  const highlight = (event: PointerEvent<HTMLDivElement>) => {
    const item = control(event.target);
    if (!item || event.pointerType === 'touch') return;
    const rect = item.getBoundingClientRect();
    item.style.setProperty('--pointer-x', `${event.clientX - rect.left}px`);
    item.style.setProperty('--pointer-y', `${event.clientY - rect.top}px`);
  };

  const press = (event: MouseEvent<HTMLDivElement>) => {
    const item = control(event.target);
    if (
      !item ||
      item.matches(':disabled, [aria-disabled=true]') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;

    item.animate(
      [
        { filter: 'brightness(.88)' },
        { filter: 'brightness(1.14)', offset: 0.45 },
        { filter: 'brightness(1)' },
      ],
      { duration: 190 },
    );
  };

  return (
    <div className="game-ui" onPointerMoveCapture={highlight} onClickCapture={press}>
      {children}
    </div>
  );
}
