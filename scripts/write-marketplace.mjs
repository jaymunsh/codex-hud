#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const marketplacePath = process.argv[2] || path.join(os.homedir(), '.agents', 'plugins', 'marketplace.json');
const entry = {
  name: 'codex-hud',
  source: {
    source: 'local',
    path: './plugins/codex-hud',
  },
  policy: {
    installation: 'AVAILABLE',
    authentication: 'ON_INSTALL',
  },
  category: 'Productivity',
};

fs.mkdirSync(path.dirname(marketplacePath), { recursive: true });

let root = {
  name: 'personal',
  interface: {
    displayName: 'Personal',
  },
  plugins: [],
};

if (fs.existsSync(marketplacePath)) {
  root = JSON.parse(fs.readFileSync(marketplacePath, 'utf8'));
}

if (!Array.isArray(root.plugins)) root.plugins = [];
const index = root.plugins.findIndex((plugin) => plugin?.name === entry.name);
if (index >= 0) {
  root.plugins[index] = { ...root.plugins[index], ...entry };
} else {
  root.plugins.push(entry);
}

fs.writeFileSync(marketplacePath, `${JSON.stringify(root, null, 2)}\n`);
