import {
  Alert, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { apiRequest, errorMessage, roleLabels, useSession } from './api';
import type { Team } from './api';
import { PageHeading } from '../WorkspaceUi';

export function TeamPage() {
  const session = useSession();
  const team = useQuery({
    queryKey: ['account-data', session.data?.user?.id, 'team'],
    queryFn: ({ signal }) => apiRequest<Team>('/team', { signal }),
    retry: false,
  });

  return (
    <Stack spacing={2}>
      <PageHeading title="내 부서" description="소속 부서의 활성 구성원과 역할을 확인합니다." />
      {team.isPending && <Typography role="status">부서 정보를 불러오는 중</Typography>}
      {team.isError && <Alert severity="error">{errorMessage(team.error)}</Alert>}
      {team.data && (
        <Stack spacing={1.5}>
          <Typography component="h2" variant="h6">{team.data.department.name}</Typography>
          <TableContainer component={Paper} variant="outlined">
            <Table aria-label="부서 구성원">
              <TableHead>
                <TableRow><TableCell>이름</TableCell><TableCell>역할</TableCell></TableRow>
              </TableHead>
              <TableBody>
                {team.data.members.map((member) => (
                  <TableRow key={member.id}>
                    <TableCell component="th" scope="row">{member.name}</TableCell>
                    <TableCell>{roleLabels[member.role]}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Stack>
      )}
    </Stack>
  );
}
