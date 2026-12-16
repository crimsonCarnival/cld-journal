import { requireOptionalNativeModule } from 'expo';

// Fingerprint, face or device PIN through the native module that
// expo-local-authentication wraps. The JS package could not be installed yet
// (pnpm EPERM, see docs/ATTACHMENTS.md "Dependencies"), but the native module
// ships in Expo Go and in builds that include it, so this calls it the way
// the package's own wrapper does (expo-local-authentication@58.0.3,
// build/LocalAuthentication.js). Once the package installs, replace this
// file's body with imports from it.

type NativeLocalAuthentication = {
  getEnrolledLevelAsync: () => Promise<number>;
  authenticateAsync: (options: {
    promptMessage: string;
    cancelLabel: string;
    disableDeviceFallback: boolean;
  }) => Promise<{ success: true } | { success: false; error: string }>;
};

const native = requireOptionalNativeModule<NativeLocalAuthentication>('ExpoLocalAuthentication');

/**
 * What can unlock the app here. `none`: the device has no screen lock, so an
 * app lock could never be opened again. `unavailable`: no native module.
 */
export type DeviceAuthLevel = 'unavailable' | 'none' | 'passcode' | 'biometric';

export async function deviceAuthLevel(): Promise<DeviceAuthLevel> {
  if (!native) return 'unavailable';
  try {
    // SecurityLevel: 0 none, 1 PIN/pattern/passcode, 2 weak and 3 strong biometrics.
    const level = await native.getEnrolledLevelAsync();
    return level <= 0 ? 'none' : level === 1 ? 'passcode' : 'biometric';
  } catch {
    return 'unavailable';
  }
}

export type AuthOutcome = 'success' | 'cancelled' | 'failed' | 'unavailable';

/** Asks for biometrics, falling back to the device PIN or passcode. */
export async function authenticate(
  promptMessage: string,
  cancelLabel: string,
): Promise<AuthOutcome> {
  if (!native) return 'unavailable';
  try {
    const result = await native.authenticateAsync({
      promptMessage,
      cancelLabel,
      disableDeviceFallback: false,
    });
    if (result.success) return 'success';
    return ['user_cancel', 'system_cancel', 'app_cancel'].includes(result.error)
      ? 'cancelled'
      : 'failed';
  } catch {
    return 'failed';
  }
}
