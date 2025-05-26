import { describe, expect, it } from 'vitest';
import { AccountApplicationIpMap, ApplicationIpAddressRecordWithRegion } from '../types';
import { buildELBIpFilterQueryStringFromActivityMap, mapTargetArrayToAccountActivityMap } from './utils';

describe('utils', () => {
  describe('mapTargetArrayToAccountActivityMap', () => {
    it('should map a current environment with a single ip', () => {
      const input: ApplicationIpAddressRecordWithRegion[] = [
        {
          applicationId: 'WebApp',
          port: '80',
          ipAddress: '10.0.3.206',
          type: 'elb',
          vpcId: 'vpc-abc123',
          accountId: '012345678901',
          region: 'ap-southeast-2',
        },
      ];

      const expected: AccountApplicationIpMap<'current'> = {
        '012345678901': {
          'ap-southeast-2': {
            'vpc-abc123': {
              '10.0.3.206': {
                ...input[0],
              },
            },
          },
        },
      };

      const output = mapTargetArrayToAccountActivityMap(input, 'current');

      expect(output).toStrictEqual(expected);
    });

    it('should map a current environment with a two ips', () => {
      const input: ApplicationIpAddressRecordWithRegion[] = [
        {
          applicationId: 'WebApp',
          port: '80',
          ipAddress: '10.0.3.206',
          type: 'elb',
          vpcId: 'vpc-abc123',
          accountId: '012345678901',
          region: 'ap-southeast-2',
        },
        {
          applicationId: 'WebApp',
          port: '80',
          ipAddress: '10.0.2.201',
          type: 'elb',
          vpcId: 'vpc-abc123',
          accountId: '012345678901',
          region: 'ap-southeast-2',
        },
      ];

      const expected: AccountApplicationIpMap<'current'> = {
        '012345678901': {
          'ap-southeast-2': {
            'vpc-abc123': {
              '10.0.3.206': {
                ...input[0],
              },
              '10.0.2.201': {
                ...input[1],
              },
            },
          },
        },
      };

      const output = mapTargetArrayToAccountActivityMap(input, 'current');
      console.log(JSON.stringify(output, null, 2));

      expect(output).toStrictEqual(expected);
    });

    it('should map a current environment with a two vpcs', () => {
      const input: ApplicationIpAddressRecordWithRegion[] = [
        {
          applicationId: 'WebApp',
          port: '80',
          ipAddress: '10.0.3.206',
          type: 'elb',
          vpcId: 'vpc-abc123',
          accountId: '012345678901',
          region: 'ap-southeast-2',
        },
        {
          applicationId: 'WebApp',
          port: '80',
          ipAddress: '10.0.2.201',
          type: 'elb',
          vpcId: 'vpc-def456',
          accountId: '012345678901',
          region: 'ap-southeast-2',
        },
      ];

      const expected: AccountApplicationIpMap<'current'> = {
        '012345678901': {
          'ap-southeast-2': {
            'vpc-abc123': {
              '10.0.3.206': {
                ...input[0],
              },
            },
            'vpc-def456': {
              '10.0.2.201': {
                ...input[1],
              },
            },
          },
        },
      };

      const output = mapTargetArrayToAccountActivityMap(input, 'current');

      expect(output).toStrictEqual(expected);
    });

    it('should map a current environment with a two regions', () => {
      const input: ApplicationIpAddressRecordWithRegion[] = [
        {
          applicationId: 'WebApp',
          port: '80',
          ipAddress: '10.0.3.206',
          type: 'elb',
          vpcId: 'vpc-abc123',
          accountId: '012345678901',
          region: 'ap-southeast-2',
        },
        {
          applicationId: 'WebApp',
          port: '80',
          ipAddress: '10.0.2.201',
          type: 'elb',
          vpcId: 'vpc-def456',
          accountId: '012345678901',
          region: 'ap-southeast-1',
        },
      ];

      const expected: AccountApplicationIpMap<'current'> = {
        '012345678901': {
          'ap-southeast-2': {
            'vpc-abc123': {
              '10.0.3.206': {
                ...input[0],
              },
            },
          },
          'ap-southeast-1': {
            'vpc-def456': {
              '10.0.2.201': {
                ...input[1],
              },
            },
          },
        },
      };

      const output = mapTargetArrayToAccountActivityMap(input, 'current');

      expect(output).toStrictEqual(expected);
    });

    it('should map a current environment with a two accounts', () => {
      const input: ApplicationIpAddressRecordWithRegion[] = [
        {
          applicationId: 'WebApp',
          port: '80',
          ipAddress: '10.0.3.206',
          type: 'elb',
          vpcId: 'vpc-abc123',
          accountId: '012345678901',
          region: 'ap-southeast-2',
        },
        {
          applicationId: 'WebApp',
          port: '80',
          ipAddress: '10.0.2.201',
          type: 'elb',
          vpcId: 'vpc-def456',
          accountId: '012345678901',
          region: 'ap-southeast-2',
        },
        {
          applicationId: 'WebApp',
          port: '80',
          ipAddress: '192.168.0.3',
          type: 'elb',
          vpcId: 'vpc-abc123',
          accountId: '98765432101',
          region: 'ap-southeast-1',
        },
        {
          applicationId: 'WebApp',
          port: '80',
          ipAddress: '192.168.0.2',
          type: 'elb',
          vpcId: 'vpc-def456',
          accountId: '98765432101',
          region: 'ap-southeast-1',
        },
      ];

      const expected: AccountApplicationIpMap<'current'> = {
        '012345678901': {
          'ap-southeast-2': {
            'vpc-abc123': {
              '10.0.3.206': {
                ...input[0],
              },
            },
            'vpc-def456': {
              '10.0.2.201': {
                ...input[1],
              },
            },
          },
        },
        '98765432101': {
          'ap-southeast-1': {
            'vpc-abc123': {
              '192.168.0.3': {
                ...input[2],
              },
            },
            'vpc-def456': {
              '192.168.0.2': {
                ...input[3],
              },
            },
          },
        },
      };

      const output = mapTargetArrayToAccountActivityMap(input, 'current');

      expect(output).toStrictEqual(expected);
    });
  });

  describe('buildELBIpFilterQueryStringFromActivityMap', () => {
    it('build a query filter string for a single account', () => {
      const input: AccountApplicationIpMap<'current'> = {
        '012345678901': {
          'ap-southeast-2': {
            'vpc-abc123': {
              '10.0.3.206': {
                applicationId: 'WebApp',
                port: '80',
                ipAddress: '10.0.3.206',
                type: 'elb',
                vpcId: 'vpc-abc123',
                accountId: '012345678901',
                region: 'ap-southeast-2',
              },
            },
          },
        },
      };

      const expected = `(
        accountid = '012345678901' AND (
          (
            region = 'ap-southeast-2' AND (
              (
                vpcid = 'vpc-abc123' AND cardinality(filter(ARRAY['10.0.3.206'], x -> x = sourceaddress)) = 0
              )
            )
          )
        )
      )`;

      const output = buildELBIpFilterQueryStringFromActivityMap(input);

      expect(output.replace(/[\n|\t|\s]*/g, '')).toStrictEqual(expected.replace(/[\n|\t|\s]*/g, ''));
    });

    it('build a query filter string for a two accounts with one vpc containing no elbs', () => {
      const input: AccountApplicationIpMap<'current'> = {
        '012345678901': {
          'ap-southeast-1': {
            'vpc-sss': {
              '10.0.3.206': {
                applicationId: 'WebApp',
                port: '80',
                ipAddress: '10.0.3.206',
                type: 'elb',
                vpcId: 'vpc-sss',
                accountId: '012345678901',
                region: 'ap-southeast-1',
              },
            },
          },
          'ap-southeast-2': {
            'vpc-abc123': {
              '10.0.3.206': {
                applicationId: 'WebApp',
                port: '80',
                ipAddress: '10.0.3.206',
                type: 'elb',
                vpcId: 'vpc-abc123',
                accountId: '012345678901',
                region: 'ap-southeast-2',
              },
            },
          },
        },
        '98765432100': {
          'ap-southeast-2': {
            'vpc-abc123': {
              '10.0.3.206': {
                applicationId: 'WebApp',
                ipAddress: '10.0.3.206',
                type: 'instance',
                vpcId: 'vpc-abc123',
                accountId: '98765432100',
                region: 'ap-southeast-2',
                instanceId: '',
                instanceType: 'a1.2xlarge',
                eniId: '',
              },
            },
          },
        },
      };

      const expected = `
      (
        accountid = '012345678901' AND (
          (
            region = 'ap-southeast-1' AND (
              (vpcid = 'vpc-sss' AND cardinality(filter(ARRAY['10.0.3.206'], x -> x = sourceaddress)) = 0)
            )
          ) OR (
            region = 'ap-southeast-2' AND (
              (vpcid = 'vpc-abc123' AND cardinality(filter(ARRAY['10.0.3.206'], x -> x = sourceaddress)) = 0)
            )
          )
        )
      ) OR (
        accountid = '98765432100' AND (
          (
            region = 'ap-southeast-2' AND (
              (vpcid = 'vpc-abc123')
            )
          )
        )
      )
      `;

      const output = buildELBIpFilterQueryStringFromActivityMap(input);

      expect(output.replace(/[\n|\t|\s]*/g, '')).toStrictEqual(expected.replace(/[\n|\t|\s]*/g, ''));
    });
  });
});
