// Small wrapper around canvas-confetti for celebratory bursts (e.g. a confirmed
// application submission). Kept isolated so the dependency is easy to swap/remove.
import confetti from 'canvas-confetti';

export function celebrate(): void {
  const colors = ['#8b5cf6', '#6366f1', '#10b981', '#22d3ee'];
  confetti({
    particleCount: 70,
    spread: 70,
    startVelocity: 38,
    origin: { x: 0.5, y: 0.75 },
    colors,
    scalar: 0.9,
    disableForReducedMotion: true,
  });
}
