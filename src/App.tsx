/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';

import type { ActiveView } from './components/Sidebar';
import type { AudioSource, Track } from './types/nuclear';

import { Sidebar } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { PlayerBar } from './components/PlayerBar';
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
  const [currentSource, setCurrentSource] = useState<AudioSource | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('Cyberpunk Synthwave');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Playlist Modal State
  const [isPlaylistModalOpen, setIsPlaylistModalOpen] = useState(false);
  const [trackForPlaylist, setTrackForPlaylist] = useState<Track | null>(null);

  const theme = useLibraryStore((s) => s.settings.theme);

  const handleSearch = (query: string, source: AudioSource | 'all') => {
    setSearchQuery(query);
    setCurrentSource(source);
    setActiveView('search');
    setSelectedPlaylistId(null);
    setIsMobileSidebarOpen(false);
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
      <div className="flex flex-col h-screen w-screen overflow-hidden bg-[var(--background)] text-[var(--foreground)] font-sans">
        {/* Top Header */}
        <TopHeader
          onSearch={handleSearch}
          currentSource={currentSource}
          setCurrentSource={setCurrentSource}
          activeView={activeView}
          setActiveView={setActiveView}
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
        />

        {/* Center Content Body */}
        <div className="flex flex-1 min-h-0 relative">
          {/* Left Sidebar */}
          <Sidebar
            activeView={activeView}
            setActiveView={(view) => {
              setActiveView(view);
              setIsMobileSidebarOpen(false);
            }}
            selectedPlaylistId={selectedPlaylistId}
            setSelectedPlaylistId={setSelectedPlaylistId}
            onOpenCreatePlaylist={() => {
              handleOpenPlaylistModal();
              setIsMobileSidebarOpen(false);
            }}
            isMobileOpen={isMobileSidebarOpen}
            onCloseMobile={() => setIsMobileSidebarOpen(false)}
          />

          {/* Main View Container */}
          <main className="flex-1 flex flex-col min-w-0 bg-[var(--background)] relative overflow-hidden" role="main">
            {activeView === 'dashboard' && (
              <DashboardView
                onSearchGenre={(genre, src) => handleSearch(genre, src || 'all')}
                onOpenPlaylistModal={handleOpenPlaylistModal}
              />
            )}

            {activeView === 'search' && (
              <SearchView
                initialQuery={searchQuery}
                initialSource={currentSource}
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

        {/* Overlays and Modals */}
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

        {/* Neo-brutalist Sonner Toasts */}
        <Toaster
          position="bottom-left"
          toastOptions={{
            style: {
              background: 'var(--muted)',
              border: 'var(--border-width) solid var(--border)',
              color: 'var(--foreground)',
              fontFamily: 'var(--font-family)',
              borderRadius: 'var(--radius-sm)',
              boxShadow: 'var(--shadow-x) var(--shadow-y) 0px var(--border)',
            },
          }}
        />
      </div>
    </QueryClientProvider>
  );
}
