"use client";

import { Drawer } from "@base-ui/react/drawer";
import { X } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

/**
 * Bottom sheet shell (Base UI Drawer, per the pick-ui-library skill). Swiping
 * down and tapping outside close it too, but the X is the visible way out.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  style,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Backdrop className="drawer-backdrop" />
        <Drawer.Viewport className="drawer-viewport">
          <Drawer.Popup className="drawer-popup" style={style}>
            <div className="drawer-bar">
              <Drawer.Close className="icon-btn drawer-close" aria-label="Close">
                <X aria-hidden="true" />
              </Drawer.Close>
            </div>
            <div className="drawer-handle" aria-hidden="true" />
            <Drawer.Content>
              <Drawer.Title className="drawer-title">{title}</Drawer.Title>
              {description && <Drawer.Description className="drawer-sub">{description}</Drawer.Description>}
              {children}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
