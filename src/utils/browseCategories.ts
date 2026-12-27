/**
 * Browse chips, mirrored from Unwalled-mobile v1.0
 * (android-app ui/App.kt: BROWSE_GENRES / BROWSE_LANGUAGES / BROWSE_ARTISTS).
 * Clicking a chip runs its search query through the normal search view.
 */

export interface BrowseChip {
  label: string;
  query: string;
}

export interface BrowseRow {
  label: string;
  chips: BrowseChip[];
}

const GENRES = [
  'pop', 'bollywood', 'rock', 'hip hop', 'lofi', 'jazz', 'classical',
  'edm', 'indie', 'metal', 'r&b', 'country', 'devotional', 'ghazal',
];

const LANGUAGES = [
  'hindi', 'english', 'tamil', 'telugu', 'punjabi', 'malayalam',
  'kannada', 'bengali', 'marathi', 'korean', 'spanish', 'japanese',
];

const ARTISTS = [
  'arijit singh', 'shreya ghoshal', 'a.r. rahman', 'anirudh ravichander',
  'diljit dosanjh', 'sidhu moose wala', 'taylor swift', 'the weeknd',
  'billie eilish', 'ed sheeran', 'eminem', 'bts',
];

export const BROWSE_ROWS: BrowseRow[] = [
  {
    label: 'style',
    chips: GENRES.map((genre) => ({ label: genre, query: `${genre} music hits` })),
  },
  {
    label: 'language',
    chips: LANGUAGES.map((language) => ({
      label: language,
      query: `${language} songs hits`,
    })),
  },
  {
    label: 'artists',
    chips: ARTISTS.map((artist) => ({ label: artist, query: artist })),
  },
];
