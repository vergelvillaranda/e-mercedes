/* eslint-disable @typescript-eslint/no-require-imports */
// Only a spawned, credential-free Next fixture process loads this preloader.
// Reuse existing outbound HTTP/TLS/DNS guards, then deny even the Unix SQL socket.
require("../tupad-persistence/next-fixture/spes-network-guard.cjs");
const net=require("node:net");
const state=Reflect.get(globalThis,Symbol.for("epeso.spes.fixture.egress"));
net.Socket.prototype.connect=function(){state.blocked++;throw new Error("READINESS_NO_DATABASE_CONNECTION_ALLOWED");};
