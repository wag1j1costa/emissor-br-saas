import React from 'react';
import { getDemoAccountsForServer, isDemoModeEnabled } from '@/lib/env';
import { getGovBrConfig } from '@/modules/integrations/govbr';
import { LoginClient } from '@/app/login/LoginClient';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  const demoMode = isDemoModeEnabled();
  const demoAccounts = getDemoAccountsForServer();
  const govbr = getGovBrConfig();
  return (
    <LoginClient
      demoMode={demoMode}
      demoAccounts={demoAccounts}
      govbrEnabled={govbr.enabled}
      govbrMode={govbr.mode}
    />
  );
}
