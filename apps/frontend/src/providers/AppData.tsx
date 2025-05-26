import React, { createContext, useContext } from 'react';
import { useGetApplications, useGetLastRun } from './Api';

type ApplicationStartupData =
  | {
      isLoading: true;
      isError: false;
      data?: undefined;
    }
  | {
      isLoading: false;
      isError: true;
      data?: undefined;
    }
  | {
      isLoading: false;
      isError: false;
      data: {
        lastRun?: number;
        applications: string[];
      };
    };

const initialData: ApplicationStartupData = {
  isLoading: true,
  isError: false,
};

const ApplicationDataContext = createContext<ApplicationStartupData>(initialData);

const ApplicationDataProvider: React.FC<any> = ({ children }) => {
  const getApplications = useGetApplications();
  const getLastUpdated = useGetLastRun();
  const isLoading = getApplications.isLoading || getLastUpdated.isLoading;
  const isError = getApplications.isError || getLastUpdated.isError;
  let data: undefined | ApplicationStartupData['data'];

  if (!isLoading && !isError) {
    data = {
      lastRun: getLastUpdated.data,
      applications: getApplications.data ?? [],
    };
  }

  return (
    <ApplicationDataContext.Provider value={{ isLoading, isError, data } as ApplicationStartupData}>
      {children}
    </ApplicationDataContext.Provider>
  );
};

export function useApplicationData() {
  const context = useContext(ApplicationDataContext);
  if (!context) {
    throw new Error('useApplicationData must be used within an ApplicationDataContextProvider');
  }
  return context;
}

export default ApplicationDataProvider;
