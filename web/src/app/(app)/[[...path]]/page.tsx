import { AppScreens } from '@/app-shell/app-screens';

/**
 * Every signed-in path renders this one page; AppScreens picks the screen
 * on the client. Moving between screens then needs no server request, so
 * the app keeps working offline once loaded.
 */
export default function AppPage() {
  return <AppScreens />;
}
