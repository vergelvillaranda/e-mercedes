import type {ReactNode} from 'react';
import {RecordModalScope} from '@/components/records/record-modal';
import '@/components/records/record-modal.css';
export default function ProgramModalLayout({children}:{children:ReactNode}){return <RecordModalScope program="JOB_FAIRS">{children}</RecordModalScope>;}
