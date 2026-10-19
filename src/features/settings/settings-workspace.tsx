"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Palette, Globe2, Bell, UserRound, Accessibility, ShieldCheck, LayoutGrid, Info, Settings, Sun, Moon, Monitor, Scan, Check, ChevronRight, Headphones, Pencil, type LucideIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { MotionSurface } from "@/components/motion/surface";
import { useSidebarPreference } from "@/components/layout/sidebar-preference";
import { SettingsPreview } from "./settings-preview";
import { DARK_PREFERENCE, REDUCED_MOTION, readDevicePreference, subscribeDevicePreference, type DevicePreference } from "./device-preference";

const unknownPreference = (): DevicePreference => "unavailable";
const readDark = () => readDevicePreference(DARK_PREFERENCE);
const readMotion = () => readDevicePreference(REDUCED_MOTION);
const subscribeDark = (listener: () => void) => subscribeDevicePreference(DARK_PREFERENCE, listener);
const subscribeMotion = (listener: () => void) => subscribeDevicePreference(REDUCED_MOTION, listener);

export const SETTINGS_CATEGORIES = [
  { id: "appearance", title: "Appearance", subtitle: "Theme, layout and display", icon: Palette },
  { id: "account", title: "Account & Profile", subtitle: "Personal information", icon: UserRound },
  { id: "notifications", title: "Notifications", subtitle: "Activity and system alerts", icon: Bell },
  { id: "language", title: "Language & Region", subtitle: "Language, timezone and dates", icon: Globe2 },
  { id: "accessibility", title: "Accessibility", subtitle: "Motion and visual preferences", icon: Accessibility },
  { id: "security", title: "Privacy & Security", subtitle: "Session and account security", icon: ShieldCheck },
  { id: "workspace", title: "Workspace Preferences", subtitle: "Data tables and workflows", icon: LayoutGrid },
  { id: "information", title: "System Information", subtitle: "Application details", icon: Info },
] as const;
type Category = typeof SETTINGS_CATEGORIES[number]["id"];
function IconTile({ icon: Icon }: { icon: LucideIcon }) { return <span className="settings-icon"><Icon aria-hidden="true" /></span>; }
function Choice({ icon: Icon, title, description, selected = false, disabled = false, onClick }: { icon: LucideIcon; title: string; description: string; selected?: boolean; disabled?: boolean; onClick?: () => void }) {
  return <button type="button" className="settings-choice" aria-pressed={selected} disabled={disabled} onClick={onClick}>
    <IconTile icon={Icon}/><span><strong>{title}</strong><small>{description}</small></span>{selected && <Check className="settings-check" aria-hidden="true"/>}
  </button>;
}
function Section({ id, children }: { id: Category; children: ReactNode }) {
  const item = SETTINGS_CATEGORIES.find(item => item.id === id)!;
  return <section className="settings-detail settings-glass" aria-labelledby={"settings-"+id}>
    <header className="settings-section-heading"><IconTile icon={item.icon}/><div><h2 id={"settings-"+id}>{item.title}</h2><p>{item.subtitle}.</p></div></header>
    <div className="settings-category-content">{children}</div>
  </section>;
}

/** Behind settings.view. Presentation controls never change account or policy.
 * Only shell-owned sidebar state is editable; no preference API. */
export function SettingsWorkspace() {
  const [category, setCategory] = useState<Category>("appearance");
  const dark = useSyncExternalStore(subscribeDark, readDark, unknownPreference);
  const motion = useSyncExternalStore(subscribeMotion, readMotion, unknownPreference);
  const sidebar = useSidebarPreference();
  return <div className="settings-workspace">
    <header className="settings-hero">
      <nav aria-label="Settings breadcrumb"><Link href="/dashboard">Dashboard</Link><ChevronRight aria-hidden="true"/><span>Settings</span></nav>
      <div className="settings-hero-copy"><IconTile icon={Settings}/><div><h1 aria-label="Application Settings">Settings</h1><p>Manage your workspace experience, account preferences and application settings.</p></div></div>
      <p className="settings-tagline">For <em>Employment<br/>Opportunities</em><span>&amp; Community Growth</span></p>
    </header>
    <div className="settings-layout">
      <aside className="settings-categories settings-glass">
        <label className="settings-mobile-category" htmlFor="settings-category">Settings category<select id="settings-category" aria-label="Settings category" value={category} onChange={event => setCategory(event.target.value as Category)}>{SETTINGS_CATEGORIES.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <nav aria-label="Settings categories" className="settings-category-nav">{SETTINGS_CATEGORIES.map(item => <button type="button" key={item.id} aria-pressed={category === item.id} aria-controls="settings-content" onClick={() => setCategory(item.id)}>
          <IconTile icon={item.icon}/><span><strong>{item.title}</strong><small>{item.subtitle}</small></span>{category === item.id && <ChevronRight className="settings-category-chevron" aria-hidden="true"/>}
        </button>)}</nav>
        <details className="settings-help"><summary><IconTile icon={Headphones}/><span><strong>Need help?</strong><small>Account and workspace assistance</small></span></summary><p>Contact your designated PESO administrator. No external support center is configured.</p></details>
      </aside>
      <MotionSurface key={category} kind="micro" id="settings-content" className="settings-content">
        {category === "appearance" ? <div className="settings-appearance settings-glass">
          <section aria-labelledby="settings-appearance" className="settings-controls">
            <header className="settings-section-heading"><IconTile icon={Palette}/><div><h2 id="settings-appearance">Appearance</h2><p>Customize how the application looks and feels on your device.</p></div></header>
            <div className="settings-control-group"><h3>Theme Mode</h3><div className="settings-theme-options" role="group" aria-label="Theme Mode · unavailable">
              <Choice icon={Sun} title="Light" description="Clean and bright interface" selected disabled/>
              <Choice icon={Moon} title="Dark" description="Reduced eye strain for low light" disabled/>
              <Choice icon={Monitor} title="System" description="Follow your device settings" disabled/>
            </div><p role="status" className="settings-device">Device appearance preference: {dark === "unavailable" ? "Not available" : dark === "yes" ? "Dark (not applied)" : "Light"}.</p>
              <Button type="button" variant="ghost" disabled className="settings-unavailable" aria-describedby="theme-unavailable">Theme switching unavailable</Button><p id="theme-unavailable" className="settings-fine-print">No theme preference is stored.</p>
            </div>
            <div className="settings-density"><div><h3>Compact Density</h3><p>A more compact layout for tables and content.</p><small>Unavailable until supported consistently across workspaces.</small></div><button type="button" role="switch" aria-label="Compact Density" aria-checked={false} disabled><span/></button></div>
            <div className="settings-control-group"><h3>Sidebar Behavior</h3><div className="settings-sidebar-options" role="group" aria-label="Desktop Sidebar Behavior">
              <Choice icon={LayoutGrid} title="Expanded" description="Show labels and icons" selected={!sidebar?.collapsed} disabled={!sidebar} onClick={() => sidebar?.setCollapsed(false)}/>
              <Choice icon={Scan} title="Collapsed" description="Show icons only" selected={sidebar?.collapsed} disabled={!sidebar} onClick={() => sidebar?.setCollapsed(true)}/>
            </div><p className="settings-fine-print">{sidebar ? "Desktop only · resets on reload. Mobile navigation stays expanded." : "Sidebar controls require the application shell."}</p></div>
            <div className="settings-control-group"><h3>Accent Color</h3><ul className="settings-swatches" aria-label="Brand palette preview · not editable">{[["Winery", "#7e212a"], ["Pastel Blue", "#bfd9dc"], ["Muted Blue", "#9ebfc8"], ["Muted Winery", "#9f5262"], ["Light Rose", "#ecd5da"], ["Blue Mist", "#edf5f5"]].map(([name, color], index) => <li key={name} title={name+" "+color}><span style={{ backgroundColor: color }} aria-hidden="true">{index === 0 && <Check/>}</span><span className="sr-only">{name} {index === 0 ? "— current accent" : "— palette preview"}</span></li>)}</ul><p className="settings-fine-print">Approved brand palette preview. Accent customization is not enabled.</p></div>
          </section>
          <aside className="settings-preview-column" aria-label="Appearance preview and brand information">
            <SettingsPreview collapsed={sidebar?.collapsed ?? false}/>
            <section className="settings-brand settings-glass" aria-labelledby="settings-brand-title"><h3 id="settings-brand-title">Brand Style</h3><p>Keep a consistent look with the e-PESO Mercedes brand.</p><div><span className="settings-brand-gradient" aria-label="Winery to Pastel Blue brand gradient"/><span className="settings-brand-lock" title="Organization branding is not editable"><Pencil aria-hidden="true"/><span className="sr-only">Organization branding is not editable</span></span></div></section>
            <div className="settings-information settings-glass"><Info aria-hidden="true"/><p><strong>Sidebar changes apply immediately in this workspace.</strong><span>Other appearance controls are previews or unavailable. No preferences are saved.</span></p></div>
          </aside>
        </div> : <Section id={category}>
          {category === "account" && <><p>Open your guarded profile or review the existing account-security information. Use the account menu to sign out.</p><div className="settings-link-row"><Link href="/profile" className={buttonVariants({variant:"outline"})}>Open profile</Link><Link href="/profile#account-security" className={buttonVariants({variant:"outline"})}>Account security information</Link></div><p>Password changes remain unavailable pending the approved Supabase reauthentication policy. No password is collected here.</p></>}
          {category === "notifications" && <><h3>In-app activity</h3><p>In-app feedback and the fictional notification preview are available. Read state is temporary and does not control delivery.</p><h3>Delivery unavailable</h3><p>Email, SMS and push notification delivery are not integrated. There are no active delivery preferences to change.</p><Button type="button" variant="outline" disabled>Notification preferences unavailable</Button></>}
          {category === "language" && <><div><label htmlFor="settings-language-value">Display language</label><select id="settings-language-value" value="en" disabled aria-describedby="language-unavailable"><option value="en">English</option></select></div><p id="language-unavailable">English is the only implemented language. Additional translations and language selection are not yet available.</p><h3>Region &amp; dates</h3><p>Reporting uses the existing Asia/Manila office context. Program dates retain their date-only semantics; no timezone or date-format preference is saved.</p></>}
          {category === "accessibility" && <><p role="status">Reduced motion: {motion === "unavailable" ? "Device preference not available" : motion === "yes" ? "On (device preference)" : "Off (device preference)"}.</p><p>The existing application styles follow your device’s reduced-motion preference. Keyboard navigation and visible focus remain enabled. There is no separate motion override or stored accessibility preference.</p><p>High-contrast and reduced-transparency device preferences use solid surface fallbacks.</p></>}
          {category === "security" && <><h3>Account protection</h3><p>Authentication, ACTIVE-account checks, role permissions and program assignments remain enforced on the server. Appearance controls cannot change them.</p><Link href="/profile#account-security" className={buttonVariants({variant:"outline"})}>Account security information</Link><p>Use the existing account menu to sign out. Session policy, password changes and provider configuration are not editable here.</p></>}
          {category === "workspace" && <><h3>Records workspace</h3><p>Search, filtering, sorting and pagination remain available within each authorized program. Shared defaults are unchanged.</p><p>Default page size, startup page and persistent workspace preferences are not configured. No database or browser-storage settings are saved.</p></>}
          {category === "information" && <><h3>e-PESO Mercedes</h3><p>Internal employee workspace · Public Employment Service Office, Mercedes, Camarines Norte.</p><dl className="settings-system-list"><div><dt>Design</dt><dd>Pastel Blue &amp; Winery · Bricolage Grotesque</dd></div><div><dt>Access</dt><dd>Server-verified authentication and program authorization</dd></div><div><dt>Preferences</dt><dd>Availability preview; no hosted preference persistence</dd></div></dl></>}
        </Section>}
      </MotionSurface>
    </div>
    <p className="settings-scope" aria-label="Settings scope notice">Availability preview only. This page does not save preferences or change your account, roles, program assignments or security settings. The desktop sidebar changes only in memory.</p>
  </div>;
}
