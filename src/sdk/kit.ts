import * as visual from './visual'
import * as media from './media'
import * as widgets from './widgets'
import * as scheduling from './scheduling'
import {
  Panel,
  Toolbar,
  Navigation,
  Sidebar,
  Tabs,
  Split,
  Dialog,
  CommandPalette,
  ContextMenu,
  Notice,
  Toast,
  Loading,
  Empty,
  ErrorState,
  Confirm,
} from './controls'
export const kit = {
  ...visual,
  ...media,
  ...widgets,
  ...scheduling,
  Panel,
  Toolbar,
  Navigation,
  Sidebar,
  Tabs,
  Split,
  Dialog,
  CommandPalette,
  ContextMenu,
  Notice,
  Toast,
  Loading,
  Empty,
  ErrorState,
  Confirm,
} satisfies typeof UI
