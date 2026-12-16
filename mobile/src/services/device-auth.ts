import { authenticateAsync, getEnrolledLevelAsync, SecurityLevel } from 'expo-local-authentication';

/**
 * What can unlock the app here. `none`: the device has no screen lock, so an
 * app lock could never be opened again. `unavailable`: the platform cannot
 * answer (for example the web build).
 */
/** Thrown by the package where the platform has no native module (web). */
const isUnavailable = (error: unknown) =>
  error instanceof Error && (error as { code?: unknown }).code === 'ERR_UNAVAILABLE';

export type DeviceAuthLevel = 'unavailable' | 'none' | 'passcode' | 'biometric';

export async function deviceAuthLevel(): Promise<DeviceAuthLevel> {
  try {
    const level = await getEnrolledLevelAsync();
    if (level === SecurityLevel.NONE) return 'none';
    return level === SecurityLevel.SECRET ? 'passcode' : 'biometric';
  } catch (error) {
    return isUnavailable(error) ? 'unavailable' : 'none';
  }
}

export type AuthOutcome = 'success' | 'cancelled' | 'failed' | 'unavailable';

/** Asks for biometrics, falling back to the device PIN or passcode. */
export async function authenticate(
  promptMessage: string,
  cancelLabel: string,
): Promise<AuthOutcome> {
  try {
    const result = await authenticateAsync({
      promptMessage,
      cancelLabel,
      disableDeviceFallback: false,
    });
    if (result.success) return 'success';
    return ['user_cancel', 'system_cancel', 'app_cancel'].includes(result.error)
      ? 'cancelled'
      : 'failed';
  } catch (error) {
    // The lock gate opens on 'unavailable', so only a missing module may
    // report it; any other error keeps the app locked.
    return isUnavailable(error) ? 'unavailable' : 'failed';
  }
}
