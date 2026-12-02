import { Module } from '@nestjs/common';
import { OracleService } from './services/oracle.service';

@Module({
  providers: [OracleService],
  exports: [OracleService],
})
export class OracleModule {}
