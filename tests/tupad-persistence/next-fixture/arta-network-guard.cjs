/* eslint-disable @typescript-eslint/no-require-imports */
// TEST PROCESS ONLY. Loaded with node --require BEFORE Next or application code.
// Not imported by production, and never installed in a user browser/session.
if (process.env.ARTA_ACTION_FIXTURE !== "isolated-only" ||
    Object.keys(process.env).some(key => /SUPABASE|^DATABASE(?:_|$)/.test(key))) {
  throw new Error("ARTA_ISOLATED_PROCESS_CONFIGURATION_REFUSED");
}
const net = require("node:net");
const state = { blocked: 0 };
const t3Socket=process.env.TUPAD_T3_SOCKET;
if(t3Socket&&(!/^\/tmp\/e-peso-t3\.[A-Za-z0-9]+\/socket$/.test(t3Socket)||process.env.TUPAD_ACTION_FIXTURE!=="isolated-only"))throw new Error("T3_ISOLATED_SOCKET_REFUSED");
const socketPath = t3Socket?t3Socket+"/.s.PGSQL.5432":"/tmp/e-peso-lp-socket.H50yECIx/s/.s.PGSQL.5432";
function refuse(category) { state.blocked++; throw new Error(`ARTA_ISOLATED_EGRESS_REFUSED_${category}`); }
const originalConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const path = typeof first === "string" ? first : first && typeof first === "object" ? first.path : undefined;
  if (path !== socketPath) return refuse("SOCKET");
  return Reflect.apply(originalConnect, this, args);
};
// No HTTP, TLS, DNS or UDP egress, including IPv4/IPv6/loopback TCP. Incoming
// HTTP server sockets do not call connect(). PostgreSQL uses only the fixed Unix socket.
for (const name of ["node:http", "node:https"]) {
  const mod = require(name); mod.request = () => refuse("HTTP"); mod.get = () => refuse("HTTP");
}
require("node:tls").connect = () => refuse("TLS");
const dns = require("node:dns");
for (const key of Object.keys(dns)) if (/^(?:lookup|resolve|reverse)/.test(key) && typeof dns[key] === "function") dns[key] = () => refuse("DNS");
for (const key of Object.keys(dns.promises)) if (/^(?:lookup|resolve|reverse)/.test(key)) dns.promises[key] = async () => refuse("DNS");
// net.Server.listen resolves even numeric hostnames. Supply the ONE literal
// binding address without invoking any resolver. Outgoing TCP remains denied.
dns.lookup = (hostname, options, callback) => {
  const done = typeof options === "function" ? options : callback;
  if (hostname !== "127.0.0.1" || typeof done !== "function") return refuse("DNS");
  Promise.resolve().then(() => options && options.all ? done(null, [{ address: "127.0.0.1", family: 4 }]) : done(null, "127.0.0.1", 4));
};
require("node:dgram").createSocket = () => refuse("UDP");
globalThis.fetch = async () => refuse("FETCH");
Object.defineProperty(globalThis, Symbol.for("epeso.arta.fixture.egress"), { value: state });
