/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';

import type { ActiveView } from './components/Sidebar';
import type { Track } from './types/nuclear';

import { Sidebar } from './components/Sidebar';
import { MobileTabBar } from './components/MobileTabBar';
import { TopHeader } from './components/TopHeader';
import { PlayerBar } from './components/PlayerBar';
import { EmbedPlayer } from './components/EmbedPlayer';
import { QueueDrawer } from './components/QueueDrawer';
import { Visualizer } from './components/Visualizer';
import { EqualizerModal } from './components/EqualizerModal';
import { LyricsModal } from './components/LyricsModal';
import { PlaylistModal } from './components/PlaylistModal';

import { DashboardView } from './components/views/DashboardView';
import { SearchView } from './components/views/SearchView';
import { FavoritesView } from './components/views/FavoritesView';
import { PlaylistsView } from './components/views/PlaylistsView';
import { PlaylistDetailView } from './components/views/PlaylistDetailView';
import { DownloadsView } from './components/views/DownloadsView';
import { SettingsView } from './components/views/SettingsView';

import { useLibraryStore } from './store/useLibraryStore';
import { useSettingsStore } from './store/useSettingsStore';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('dashboard');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('Cyberpunk Synthwave');

  // Playlist Modal State
  const [isPlaylistModalOpen, setIsPlaylistModalOpen] = useState(false);
  const [trackForPlaylist, setTrackForPlaylist] = useState<Track | null>(null);

  const theme = useLibraryStore((s) => s.settings.theme);
  const accentId = useSettingsStore((s) => s.accentId);
  const miniWindow = useSettingsStore((s) => s.miniWindow);

  // Accent presets are CSS vars keyed off data-accent (tokens.css);
  // .dark variants ride along with the theme class below.
  React.useEffect(() => {
    document.documentElement.dataset.accent = accentId;
  }, [accentId]);

  const handleSearch = (query: string) => {
    setSearchQuery(query);
    setActiveView('search');
    setSelectedPlaylistId(null);
  };

  const handleOpenPlaylistModal = (track?: Track) => {
    setTrackForPlaylist(track || null);
    setIsPlaylistModalOpen(true);
  };

  // System preference detection & theme application
  React.useEffect(() => {
    const root = document.documentElement;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const updateDarkClass = () => {
      const isDark = theme === 'dark' || (theme === 'system' && mediaQuery.matches);
      if (isDark) {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
    };

    updateDarkClass();

    const handler = () => {
      if (theme === 'system') updateDarkClass();
    };

    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }, [theme]);

  return (
    <QueryClientProvider client={queryClient}>
      <div className={`flex flex-col h-dvh w-full overflow-hidden bg-paper text-ink font-body${miniWindow ? ' mini-window' : ''}`}>
        {/* Top Header */}
        <TopHeader onSearch={handleSearch} setActiveView={setActiveView} />

        {/* Center Content Body */}
        <div className="flex flex-1 min-h-0 relative">
          {/* Left Sidebar */}
          <Sidebar
            activeView={activeView}
            setActiveView={setActiveView}
            selectedPlaylistId={selectedPlaylistId}
            setSelectedPlaylistId={setSelectedPlaylistId}
            onOpenCreatePlaylist={() => handleOpenPlaylistModal()}
          />

          {/* Main View Container */}
          <main className="flex-1 flex flex-col min-w-0 bg-paper relative overflow-hidden" role="main">
            {activeView === 'dashboard' && (
              <DashboardView
                onSearchGenre={(genre) => handleSearch(genre)}
                onOpenPlaylistModal={handleOpenPlaylistModal}
              />
            )}

            {activeView === 'search' && (
              <SearchView
                key={searchQuery}
                initialQuery={searchQuery}
                onOpenPlaylistModal={handleOpenPlaylistModal}
              />
            )}

            {activeView === 'favorites' && (
              <FavoritesView onOpenPlaylistModal={handleOpenPlaylistModal} />
            )}

            {activeView === 'playlists' && (
              <PlaylistsView
                onSelectPlaylist={(id) => {
                  setSelectedPlaylistId(id);
                  setActiveView('playlist-detail');
                }}
                onOpenCreateModal={() => handleOpenPlaylistModal()}
              />
            )}

            {activeView === 'playlist-detail' && selectedPlaylistId && (
              <PlaylistDetailView
                playlistId={selectedPlaylistId}
                onBack={() => {
                  setSelectedPlaylistId(null);
                  setActiveView('playlists');
                }}
              />
            )}

            {activeView === 'downloads' && <DownloadsView />}

            {activeView === 'settings' && <SettingsView />}
          </main>

          {/* Right Playback Queue Slide-over Drawer */}
          <QueueDrawer />
        </div>

        {/* Bottom Persistent Audio Player Dock */}
        <PlayerBar />

        {/* Mobile bottom tab bar, under the player */}
        <MobileTabBar
          activeView={activeView}
          setActiveView={(view) => {
            setActiveView(view);
            if (view !== 'playlist-detail') setSelectedPlaylistId(null);
          }}
        />

        {/* Overlays and Modals */}
        <EmbedPlayer />
        <Visualizer />
        <EqualizerModal />
        <LyricsModal />
        <PlaylistModal
          isOpen={isPlaylistModalOpen}
          onClose={() => {
            setIsPlaylistModalOpen(false);
            setTrackForPlaylist(null);
          }}
          trackToAdd={trackForPlaylist}
        />

        <Toaster
          position="bottom-center"
          toastOptions={{
            style: {
              background: 'var(--color-paper-2)',
              border: '1px solid var(--color-rule)',
              color: 'var(--color-ink)',
              fontFamily: 'var(--font-body)',
              borderRadius: 'var(--radius-card)',
              boxShadow: 'var(--shadow-card)',
            },
          }}
        />
      </div>
    </QueryClientProvider>
  );
}
