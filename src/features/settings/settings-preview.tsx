import { Bell, CalendarDays, ChartNoAxesCombined, LayoutDashboard, Search, Users } from "lucide-react";

/** Code-native illustration: invented counts, no application data or API.
 * Not a live iframe, a real account, or operational statistics. */
export function SettingsPreview({ collapsed }: { collapsed: boolean }) {
  return <section className="settings-live settings-glass" aria-labelledby="settings-live-title">
    <header><h3 id="settings-live-title">Live Preview</h3><span><i/>Illustrative</span></header>
    <div className="settings-miniature" data-collapsed={collapsed} role="img" aria-label={`Fictional dashboard illustration with ${collapsed ? "collapsed" : "expanded"} sidebar. Not operational records.`}>
      <div className="settings-mini-sidebar" aria-hidden="true"><strong>e-PESO</strong>{[LayoutDashboard, Search, CalendarDays, Users, ChartNoAxesCombined].map((Icon, index) => <div key={index}><Icon/><span>{["Dashboard", "Search", "Calendar", "Programs", "Reports"][index]}</span></div>)}</div>
      <div className="settings-mini-main" aria-hidden="true"><div className="settings-mini-top"><Search/><span>Search the workspace…</span><Bell/><span className="settings-mini-avatar">S</span></div><p className="settings-mini-greeting">Your workspace, at a glance</p>
        <div className="settings-mini-kpis">{["Applications", "Programs", "Referrals", "Activities"].map((label,index) => <div key={label}><span>{label}</span><strong>{[24,10,9,6][index]}</strong></div>)}</div>
        <div className="settings-mini-charts"><section><strong>Illustrative activity</strong><svg viewBox="0 0 240 130" preserveAspectRatio="none"><defs><linearGradient id="settings-preview-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6d9eac" stopOpacity=".45"/><stop offset="100%" stopColor="#bfd9dc" stopOpacity="0"/></linearGradient></defs>{[30,60,90,120].map(y => <path key={y} d={`M0 ${y}H240`} stroke="#a4bec633" fill="none"/>)}<path d="M0 110C20 110 20 65 45 75S75 115 95 78S120 20 145 45S175 100 195 60S220 40 240 15V130H0Z" fill="url(#settings-preview-fill)"/><path d="M0 110C20 110 20 65 45 75S75 115 95 78S120 20 145 45S175 100 195 60S220 40 240 15" fill="none" stroke="#3e7185" strokeWidth="2"/></svg><div className="settings-mini-months">Jan <span>Mar</span><span>May</span></div></section><section><strong>Program distribution</strong><div className="settings-mini-donut"/><small>Fictional samples</small></section></div>
        <div className="settings-mini-bottom"><section><strong>Recent activities</strong>{["Application reviewed", "Program record updated", "Meeting scheduled"].map(item => <p key={item}><i/>{item}</p>)}</section><section><strong>Upcoming schedule</strong>{["Program orientation", "Workspace review", "Training session"].map(item => <p key={item}><CalendarDays/>{item}</p>)}</section></div>
      </div>
    </div><p className="settings-preview-caption">Fictional layout illustration · responds to sidebar selection only.</p>
  </section>;
}
