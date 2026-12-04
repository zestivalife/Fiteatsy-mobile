import {
  recoverRegisteredHealthSyncRuntime,
  registerHealthSyncRuntimeRecovery
} from '../src/services/healthSyncRuntimeRecovery';

test('runtime recovery invokes only the active account health coordinator', async () => {
  const recover = jest.fn().mockResolvedValue(undefined);
  const unregister = registerHealthSyncRuntimeRecovery({ accountId: 'account-a', recover });

  await recoverRegisteredHealthSyncRuntime('account-b');
  expect(recover).not.toHaveBeenCalled();

  await recoverRegisteredHealthSyncRuntime('account-a');
  expect(recover).toHaveBeenCalledTimes(1);

  unregister();
  await recoverRegisteredHealthSyncRuntime('account-a');
  expect(recover).toHaveBeenCalledTimes(1);
});
