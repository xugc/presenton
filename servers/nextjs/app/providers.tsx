'use client';

import { Provider } from 'react-redux';
import { store } from '../store/store';
import { NextIntlClientProvider } from 'next-intl';
import zh from '../messages/zh.json';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale="zh" messages={zh}>
      <Provider store={store}>
        {children}
      </Provider>
    </NextIntlClientProvider>
  );
}
