import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useTheme } from '../../lib/theme';
import { useProfileDrawer } from './Sidebar';
import { ProfilePanelContent } from '../../pages/Profile';

export function ProfileDrawer() {
  const { open, toggle } = useProfileDrawer();
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <>
      {open && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40" onClick={toggle} />
      )}

      <div
        className={cn(
          'fixed right-0 top-0 h-full w-full sm:w-[700px] flex flex-col z-50',
          'transition-transform duration-300 ease-in-out',
          isDark
            ? 'bg-[#0b1212] border-l border-white/[0.06]'
            : 'bg-[#eef3f1] border-l border-teal-200/70 shadow-[-4px_0_28px_rgba(0,0,0,0.08)]',
          open ? 'translate-x-0' : 'translate-x-full',
        )}
      >
        <div className={cn(
          'flex items-center justify-between px-6 py-4 border-b flex-shrink-0',
          isDark ? 'border-white/[0.06]' : 'border-slate-100',
        )}>
          <span className={cn('text-sm font-semibold', isDark ? 'text-white' : 'text-slate-800')}>
            Candidate Profile
          </span>
          <button
            onClick={toggle}
            className={cn(
              'p-1.5 rounded-lg transition-colors cursor-pointer',
              isDark
                ? 'text-slate-500 hover:text-slate-200 hover:bg-white/5'
                : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100',
            )}
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <ProfilePanelContent />
        </div>
      </div>
    </>
  );
}
