import React from 'react';
import { Compass, Search, Heart, ListMusic, Download } from 'lucide-react';
import type { ActiveView } from './Sidebar';

interface MobileTabBarProps {
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
}

const tabs = [
  { id: 'dashboard', label: 'home', icon: Compass },
  { id: 'search', label: 'search', icon: Search },
  { id: 'favorites', label: 'favorites', icon: Heart },
  { id: 'playlists', label: 'playlists', icon: ListMusic },
  { id: 'downloads', label: 'downloads', icon: Download },
] as const;

export const MobileTabBar: React.FC<MobileTabBarProps> = ({ activeView, setActiveView }) => (
  <nav
    className="md:hidden shrink-0 bg-paper border-t hairline safe-bottom"
    aria-label="main navigation"
  >
    <div className="flex items-stretch px-1">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive =
          activeView === tab.id || (tab.id === 'playlists' && activeView === 'playlist-detail');
        return (
          <button
            key={tab.id}
            onClick={() => setActiveView(tab.id)}
            className="tab-item"
            data-active={isActive}
            aria-current={isActive ? 'page' : undefined}
          >
            <Icon className="w-5 h-5" />
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  </nav>
);
