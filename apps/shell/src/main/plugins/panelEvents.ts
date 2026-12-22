export interface PanelIdentity {
  pluginId: string
  panelId: string
}

export interface PanelLifecycleEvent extends PanelIdentity {
  type: 'panelOpen' | 'panelClose'
}

export function panelSwitchEvents(
  previous: PanelIdentity | null,
  next: PanelIdentity,
): PanelLifecycleEvent[] {
  const events: PanelLifecycleEvent[] = []
  if (
    previous !== null &&
    (previous.pluginId !== next.pluginId || previous.panelId !== next.panelId)
  ) {
    events.push({ type: 'panelClose', ...previous })
  }
  events.push({ type: 'panelOpen', ...next })
  return events
}
