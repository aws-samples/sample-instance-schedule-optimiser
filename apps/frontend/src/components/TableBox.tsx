import { Box, SpaceBetween } from '@cloudscape-design/components';
import React from 'react';

export default function TableBox(text: string): JSX.Element {
  return (
    <Box margin={{ vertical: 'xs' }} textAlign="center" color="inherit">
      <SpaceBetween size="m">
        <b>{text}</b>
      </SpaceBetween>
    </Box>
  );
}
