"use client";

import { Drawer } from "@base-ui/react/drawer";
import { X } from "lucide-react";
import { SettingsPanel } from "./SettingsPanel";

/**
 * Settings as a sheet, opened from "Change" under the Streak tab's goal. The
 * Saved tab shows the same panel inline. Everything stays on this device.
 */
export function SettingsSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Backdrop className="drawer-backdrop" />
        <Drawer.Viewport className="drawer-viewport">
          <Drawer.Popup className="drawer-popup settings">
            <div className="drawer-bar">
              <Drawer.Close className="icon-btn drawer-close" aria-label="Close settings">
                <X aria-hidden="true" />
              </Drawer.Close>
            </div>
            <div className="drawer-handle" aria-hidden="true" />
            <Drawer.Content>
              <Drawer.Title className="settings-title">Settings</Drawer.Title>
              <Drawer.Description className="sr-only">
                Choose the kinds of story you see and your daily goal.
              </Drawer.Description>
              <SettingsPanel onNavigate={() => onOpenChange(false)} />
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
