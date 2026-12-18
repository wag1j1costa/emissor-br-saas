import type { Metadata } from 'next';
import './globals.css';
import { SessionProvider } from '@/components/SessionProvider';

export const metadata: Metadata = {
  title: 'EmissorBR — Emissão Fiscal, CRM e Gestão para MEI, Serviços, Comércio e Saúde',
  description:
    'Plataforma brasileira para emitir NFS-e, NF-e, NFC-e, gerenciar clientes, financeiro, calculadoras tributárias e rotinas de saúde com isolamento LGPD.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen antialiased">
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
