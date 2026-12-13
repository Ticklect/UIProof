#!/usr/bin/env node
import { main } from "./install-clients.mjs";
try { main(); } catch (error) { console.error("UIProof: " + error.message); process.exitCode = 1; }
