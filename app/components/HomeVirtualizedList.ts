import React, { createContext } from "react";

export interface HomeVirtualizedListItem {
  key: string;
  element: React.ReactElement | null;
  sectionHeader?: boolean;
  stickyHeader?: React.ReactElement | null;
}

export const HomeScrollTickContext = createContext(0);
