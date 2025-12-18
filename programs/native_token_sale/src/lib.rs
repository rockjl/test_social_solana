mod state;
mod instruction;
mod error;
mod processor;

use solana_program::{
    entrypoint::{self, ProgramResult, entrypoint}, 
    pubkey::Pubkey,
    account_info::AccountInfo,
};

entrypoint!(process_instruction);

fn process_instruction(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    instruction_data: &[u8],
) -> ProgramResult {
    processor::Processor::process_instruction(program_id, accounts, instruction_data)
}